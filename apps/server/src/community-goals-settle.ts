import {
	COMMUNITY_HOUR_MS,
	COMMUNITY_WEEK_MS,
	type CommunityGoalDefinition,
	communityContributorTier,
	communityGoalsBetween,
	communityRewards,
	type RenownAdminConfig,
} from "@renown/game-data";
import type { Db } from "mongodb";

import {
	REWARD_GRANTS,
	type StoredRewardGrant,
	type StoredXpGrant,
	XP_GRANTS,
} from "./birthday-store";
import {
	forgetCommunityBoards,
	workOutBoard,
	workOutFight,
} from "./community-goals-board";
import {
	COMMUNITY_REWARDS,
	COMMUNITY_SETTLEMENTS,
	communityGoalSetup,
	type StoredCommunityReward,
	type StoredSettlement,
} from "./community-goals-model";
import { insertOnce, upsertOnce } from "./lib/mongo-once";
import { whole } from "./lib/stored-values";
import { notifyCommunityGoal } from "./notification-producers";

// Settling community goals: once a fight is over, every merc who fought is
// paid what they earned, once (see community-goals-model.ts for the ledger).

/** A fight is settled this long after it ends, so the last syncs are in. */
export const COMMUNITY_SETTLE_GRACE_MS = 10 * 60_000;

/** Fights that ended this long ago are no longer settled. */
const SETTLE_LOOKBACK_MS = 6 * COMMUNITY_WEEK_MS;

/** The plugin pays at most this much XP for one grant (birthdays.inc). */
const XP_GRANT_MAX = 1000;

/** Settlement is looked for at most this often by one API process. */
const SETTLE_EVERY_MS = 60_000;

/** XP owed through the grant path, in grants the plugin pays whole. */
async function owe(
	db: Db,
	goal: CommunityGoalDefinition,
	steamId: string,
	xp: number,
	now: Date
): Promise<void> {
	const parts = Math.ceil(xp / XP_GRANT_MAX);
	for (let part = 0; part < parts; part++) {
		const amount = Math.min(XP_GRANT_MAX, xp - part * XP_GRANT_MAX);
		await upsertOnce(() =>
			db.collection<StoredXpGrant>(XP_GRANTS).updateOne(
				{ _id: `community:${goal.id}:${steamId}:${part}` },
				{
					$setOnInsert: {
						createdAt: now,
						label:
							parts > 1
								? `Community contract, ${goal.boss.name} (${part + 1} of ${parts})`
								: `Community contract, ${goal.boss.name}`,
						paidAt: null,
						paidBy: null,
						source: "community-goal",
						steamId,
						xp: amount,
					},
				},
				{ upsert: true }
			)
		);
	}
}

/** Gives a Locker item once, as birthday keepsakes are. */
async function giveItem(
	db: Db,
	steamId: string,
	item: { itemId: string; kind: string; label: string },
	now: Date
): Promise<void> {
	await insertOnce(
		db.collection<StoredRewardGrant>(REWARD_GRANTS),
		`${steamId}:${item.itemId}`,
		{
			at: now,
			bars: 0,
			itemId: item.itemId,
			kind: item.kind,
			label: item.label,
			source: "community-goal",
			steamId,
		}
	);
}

/**
 * Pays every merc of one fight that is over: the rewards they earned and
 * their contributor tier. Only closed hours count, so the answer cannot
 * change. Returns false while the fight runs.
 */
export async function settleCommunityGoal(
	db: Db,
	goal: CommunityGoalDefinition,
	now: Date
): Promise<boolean> {
	const end = Date.parse(goal.endsAt);
	const closed =
		Math.floor(
			(now.getTime() - COMMUNITY_SETTLE_GRACE_MS) / COMMUNITY_HOUR_MS
		) * COMMUNITY_HOUR_MS;
	const cutoff = Math.min(end, closed);
	if (cutoff <= Date.parse(goal.startsAt)) {
		return false;
	}
	// The fight first, from the few community tallies: only a fight that is
	// over reads every merc's.
	const fight = await workOutFight(db, goal, cutoff, false);
	const { state } = fight;
	if (state.status !== "defeated" && state.status !== "escaped") {
		return false;
	}
	const board = await workOutBoard(db, goal, cutoff, false, fight);
	const ledger = db.collection<StoredCommunityReward>(COMMUNITY_REWARDS);
	let place = 0;
	for (const merc of board.ranking) {
		place += 1;
		const earned = communityRewards(goal, state, {
			damage: merc.damage,
			rank: place,
		}).filter((entry) => entry.status === "earned");
		const tier = communityContributorTier(goal, merc.damage).tier;
		const xp = Math.max(
			0,
			Math.round(
				earned.reduce((sum, entry) => sum + whole(entry.reward.xp), 0) +
					whole(tier?.xp)
			)
		);
		const items = earned.flatMap(({ reward }) =>
			reward.itemId && reward.kind !== "xp" && reward.kind !== "trophy"
				? [reward.itemId]
				: []
		);
		const _id = `${goal.id}:${merc.steamId}`;
		// The merc's row is written once. Whatever it says is what is paid,
		// so a settlement run again after a crash pays the same.
		await insertOnce(ledger, _id, {
			at: now,
			damage: merc.damage,
			goalId: goal.id,
			items,
			rank: place,
			rewards: earned.map((entry) => entry.reward.id),
			steamId: merc.steamId,
			tier: tier?.id ?? null,
			xp,
		});
		const row = await ledger.findOne({ _id });
		if (!row) {
			continue;
		}
		if (whole(row.xp) > 0) {
			await owe(db, goal, merc.steamId, whole(row.xp), now);
		}
		for (const itemId of Array.isArray(row.items) ? row.items : []) {
			const reward = goal.rewards.find((entry) => entry.itemId === itemId);
			await giveItem(
				db,
				merc.steamId,
				{
					itemId,
					kind: reward?.kind ?? "title",
					label: reward?.name ?? itemId,
				},
				now
			);
		}
		// One notification per merc who fought: how it ended for them.
		await notifyCommunityGoal(
			db,
			{ steamId: merc.steamId, tier: tier?.name ?? null, xp: whole(row.xp) },
			{ defeated: state.status === "defeated", id: goal.id, name: goal.name },
			now
		);
	}
	await insertOnce(
		db.collection<StoredSettlement>(COMMUNITY_SETTLEMENTS),
		goal.id,
		{
			at: now,
			defeatedAt: state.defeatedAt ? new Date(state.defeatedAt) : null,
			mercs: board.ranking.length,
			status: state.status,
		}
	);
	return true;
}

/** Settles every fight of the last few weeks that is over and not yet
 * settled. Returns the ids settled now. */
export async function settleCommunityGoals(
	db: Db,
	config: RenownAdminConfig,
	now: Date
): Promise<string[]> {
	const { goals, options } = communityGoalSetup(config);
	const at = now.getTime();
	const candidates = communityGoalsBetween(
		goals,
		at - SETTLE_LOOKBACK_MS,
		at,
		options
	);
	if (candidates.length === 0) {
		return [];
	}
	const done = new Set(
		(
			await db
				.collection<StoredSettlement>(COMMUNITY_SETTLEMENTS)
				.find({ _id: { $in: candidates.map((goal) => goal.id) } })
				.toArray()
		).map((row) => row._id)
	);
	const settled: string[] = [];
	for (const goal of candidates) {
		if (!done.has(goal.id) && (await settleCommunityGoal(db, goal, now))) {
			settled.push(goal.id);
		}
	}
	return settled;
}

let lastSettle = Number.NEGATIVE_INFINITY;
let settling: Promise<string[]> | null = null;

/** Settlement, at most once a minute per process and one at a time. */
export function settleCommunityGoalsSometimes(
	db: Db,
	config: RenownAdminConfig,
	now: Date
): Promise<string[]> {
	const at = now.getTime();
	if (settling) {
		return settling;
	}
	if (at >= lastSettle && at - lastSettle < SETTLE_EVERY_MS) {
		return Promise.resolve([]);
	}
	lastSettle = at;
	settling = settleCommunityGoals(db, config, now).finally(() => {
		settling = null;
	});
	return settling;
}

/** Forgets when settlement last ran. For tests. */
export function forgetCommunitySettling(): void {
	lastSettle = Number.NEGATIVE_INFINITY;
	settling = null;
	forgetCommunityBoards();
}
