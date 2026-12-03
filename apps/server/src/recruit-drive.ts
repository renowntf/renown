import {
	DEFAULT_TUNABLES,
	EARLY_REWARDS,
	earlyRewardEarned,
	type RecruitDrive,
	type RecruitOrderId,
	recruitXpWith,
	type TunableValues,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import type { StoredEnlistment } from "./enlistment";
import { announceOnce, isDuplicateKey } from "./lib/mongo-once";
import { Database } from "./services/database";
import {
	type ClaimableOrder,
	ENLISTMENTS,
	RECRUIT_DRIVES,
	RECRUIT_PAYOUTS,
	type RecruitPayout,
	type StoredRecruitDrive,
	type StoredRecruitPayout,
	utcDay,
} from "./recruit-drive-model";
import { callUpLinkName } from "./recruit-drive-call-up";
export {
	CLAIMABLE_ORDERS,
	RECRUIT_DRIVES,
	RECRUIT_PAYOUTS,
	utcDay,
} from "./recruit-drive-model";
export type {
	ClaimableOrder,
	RecruitPayout,
	StoredRecruitDrive,
	StoredRecruitPayout,
} from "./recruit-drive-model";
export {
	CALL_UP_CODE,
	callUpHandleBase,
	callUpLinkName,
	ensureCallUpCode,
	ensureCallUpHandle,
	findCallUpOwner,
	readCallUpSender,
} from "./recruit-drive-call-up";

// The recruitment drive: waitlist contracts for enlisted mercs, before the
// servers open. The rules, XP and rewards are in `@renown/game-data`
// (recruitment.ts), the same file as the site's board.
//
// - Report for duty once per UTC day. The streak counts days in a row, and
//   the best streak is kept, so streak rewards stay earned.
// - Every enlisted merc has a call-up code. A friend who enlists for the first
//   time through the merc's link (/join/NAME, or the older /enlist?by=CODE) is credited to them once,
//   and counts again when that friend links Steam. Nobody can credit
//   themselves, and an account that was already on the list never counts.
// - Orders: enlisting, Steam, region and the opening notice are read from
//   the enlistment itself; the site can only claim the two it sees happen
//   (the call-up link shared, the Season 0 update read).
// - Everything is banked. On opening day (RENOWN_PLAY=open) the first game
//   server sync of the merc's Steam account pays the banked XP once.

function emptyDrive(userId: string, now: Date): StoredRecruitDrive {
	return {
		_id: userId,
		bestStreak: 0,
		checkInTotal: 0,
		claimed: [],
		lastCheckInDay: -1,
		streak: 0,
		updatedAt: now,
	};
}

/** The drive as the API answers it, from what is stored. */
export async function readRecruitDrive(
	db: Db,
	enlistment: StoredEnlistment,
	now: number
): Promise<RecruitDrive> {
	const [code, stored, enlisted, steam] = await Promise.all([
		callUpLinkName(db, enlistment),
		db
			.collection<StoredRecruitDrive>(RECRUIT_DRIVES)
			.findOne({ _id: enlistment._id }),
		db
			.collection<StoredEnlistment>(ENLISTMENTS)
			.countDocuments({ referredBy: enlistment._id }),
		db
			.collection<StoredEnlistment>(ENLISTMENTS)
			.countDocuments({ referredBy: enlistment._id, steamId: { $ne: null } }),
	]);
	const drive = stored ?? emptyDrive(enlistment._id, new Date(now));
	const today = utcDay(now);
	// A streak that missed yesterday is broken; the best one is kept.
	const streak =
		drive.lastCheckInDay >= today - 1 ? Math.max(0, drive.streak) : 0;
	const done: RecruitOrderId[] = ["enlist"];
	if (enlistment.steamId) {
		done.push("steam");
	}
	if (enlistment.region) {
		done.push("region");
	}
	if (enlistment.email) {
		done.push("notice");
	}
	for (const order of drive.claimed) {
		if (!done.includes(order)) {
			done.push(order);
		}
	}
	return {
		checkIns: {
			best: Math.max(drive.bestStreak, streak),
			streak,
			today: drive.lastCheckInDay === today,
			total: Math.max(0, drive.checkInTotal),
		},
		done,
		referrals: { code, enlisted, steam },
	};
}

/** The drive as the board reads it: the drive, what it has earned, and the
 * opening-day payout once it happened. */
export interface RecruitStanding extends RecruitDrive {
	/** Early rewards earned, by id: live before opening, frozen at payout. */
	earlyRewards: string[];
	/** Set once a game server paid the drive on opening day. */
	payout: { paidAt: string; xp: number } | null;
}

/** Early rewards an enlisted merc has earned, from a live drive. */
export function earnedEarlyRewards(
	drive: RecruitDrive,
	enlistment: StoredEnlistment,
	values: TunableValues = DEFAULT_TUNABLES
): string[] {
	if (!values.recruitment.earlyRewards) {
		return [];
	}
	return EARLY_REWARDS.filter((reward) =>
		earlyRewardEarned(reward, drive, { steam: enlistment.steamId !== null })
	).map((reward) => reward.id);
}

export async function readRecruitStanding(
	db: Db,
	enlistment: StoredEnlistment,
	now: number
): Promise<RecruitStanding> {
	const [drive, payout] = await Promise.all([
		readRecruitDrive(db, enlistment, now),
		db
			.collection<StoredRecruitPayout>(RECRUIT_PAYOUTS)
			.findOne({ _id: enlistment._id }),
	]);
	return {
		...drive,
		earlyRewards: payout
			? payout.rewards
			: earnedEarlyRewards(drive, enlistment),
		payout:
			payout?.announcedAt instanceof Date
				? { paidAt: payout.announcedAt.toISOString(), xp: payout.xp }
				: null,
	};
}

/**
 * The early rewards of the merc behind a Steam account, for public profiles:
 * what the drive earned, frozen on opening day. Empty for an account that
 * never enlisted.
 */
export async function readEarlyRewardsOf(
	db: Db,
	steamId: string,
	now: number
): Promise<{ id: string; kind: string; label: string }[]> {
	const account = await db
		.collection<{ accountId?: string; providerId?: string; userId?: string }>(
			"account"
		)
		.findOne({ accountId: steamId, providerId: "steam" });
	if (!account?.userId) {
		return [];
	}
	const enlistment = await db
		.collection<StoredEnlistment>(ENLISTMENTS)
		.findOne({ _id: account.userId });
	if (!enlistment) {
		return [];
	}
	const standing = await readRecruitStanding(db, enlistment, now);
	return EARLY_REWARDS.filter((reward) =>
		standing.earlyRewards.includes(reward.id)
	).map((reward) => ({
		id: reward.id,
		kind: reward.kind,
		label: reward.label,
	}));
}

/**
 * Reports for duty today. A second report on the same day changes nothing.
 * Two reports at once count once: the write only goes through while the
 * stored last day is still the one this request read.
 */
export async function checkIn(db: Db, userId: string, now: number) {
	const drives = db.collection<StoredRecruitDrive>(RECRUIT_DRIVES);
	const today = utcDay(now);
	for (let attempt = 0; attempt < 3; attempt++) {
		const stored = await drives.findOne({ _id: userId });
		if (!stored) {
			try {
				await drives.insertOne({
					...emptyDrive(userId, new Date(now)),
					bestStreak: 1,
					checkInTotal: 1,
					lastCheckInDay: today,
					streak: 1,
				});
				return;
			} catch (error) {
				if (isDuplicateKey(error)) {
					continue;
				}
				throw error;
			}
		}
		if (stored.lastCheckInDay === today) {
			return;
		}
		const streak =
			stored.lastCheckInDay === today - 1 ? Math.max(0, stored.streak) + 1 : 1;
		const result = await drives.updateOne(
			{ _id: userId, lastCheckInDay: stored.lastCheckInDay },
			{
				$set: {
					bestStreak: Math.max(stored.bestStreak, streak),
					checkInTotal: Math.max(0, stored.checkInTotal) + 1,
					lastCheckInDay: today,
					streak,
					updatedAt: new Date(now),
				},
			}
		);
		if (result.modifiedCount === 1) {
			return;
		}
	}
}

/** Marks an order the site saw happen. */
export async function claimOrder(
	db: Db,
	userId: string,
	order: ClaimableOrder,
	now: number
) {
	const drives = db.collection<StoredRecruitDrive>(RECRUIT_DRIVES);
	const result = await drives.updateOne(
		{ _id: userId },
		{ $addToSet: { claimed: order }, $set: { updatedAt: new Date(now) } }
	);
	if (result.matchedCount === 0) {
		try {
			await drives.insertOne({
				...emptyDrive(userId, new Date(now)),
				claimed: [order],
			});
		} catch (error) {
			if (!isDuplicateKey(error)) {
				throw error;
			}
			await drives.updateOne(
				{ _id: userId },
				{ $addToSet: { claimed: order } }
			);
		}
	}
}

/**
 * On opening day: the banked drive of the merc behind a Steam account, handed
 * to one game server once, which pays the XP. Null when there is nothing to
 * pay or it was paid already. Only runs once play is open.
 */
export async function strikeRecruitPayout(
	db: Db,
	merc: { serverId: string; steamId: string },
	now: number,
	/** Admin's tunables: the drive's XP and the early rewards switch. */
	values: TunableValues = DEFAULT_TUNABLES
): Promise<RecruitPayout | null> {
	const account = await db
		.collection<{ accountId?: string; providerId?: string; userId?: string }>(
			"account"
		)
		.findOne({ accountId: merc.steamId, providerId: "steam" });
	const userId = account?.userId;
	if (!userId) {
		return null;
	}
	const payouts = db.collection<StoredRecruitPayout>(RECRUIT_PAYOUTS);
	const existing = await payouts.findOne({ _id: userId });
	if (existing?.announcedAt instanceof Date) {
		return null;
	}
	if (!existing) {
		const enlistment = await db
			.collection<StoredEnlistment>(ENLISTMENTS)
			.findOne({ _id: userId });
		if (!enlistment) {
			return null;
		}
		const drive = await readRecruitDrive(db, enlistment, now);
		const xp = recruitXpWith(drive, values);
		const rewards = earnedEarlyRewards(drive, enlistment, values);
		try {
			// The drive is frozen here: what it was worth when the servers opened.
			await payouts.insertOne({
				_id: userId,
				announcedAt: null,
				announcedBy: null,
				rewards,
				steamId: merc.steamId,
				struckAt: new Date(now),
				xp,
			});
		} catch (error) {
			if (!isDuplicateKey(error)) {
				throw error;
			}
		}
	}
	// Only the call that flips `announcedAt` hands the payout out.
	const claimed = (await announceOnce(
		payouts,
		userId,
		new Date(now),
		merc.serverId
	))
		? await payouts.findOne({ _id: userId })
		: null;
	if (!claimed || claimed.xp <= 0) {
		return null;
	}
	return {
		rewards: EARLY_REWARDS.filter((reward) =>
			claimed.rewards.includes(reward.id)
		).map((reward) => reward.label),
		xp: claimed.xp,
	};
}

/** Indexes for the drive, created in the background at start. */
export const ensureRecruitIndexes = Effect.gen(function* () {
	const database = yield* Database;
	const [, failed] = yield* Effect.partition(
		[
			// Only real codes and handles are unique: a new enlistment
			// stores no code yet (null), and many may.
			database.run((db) =>
				db.collection(ENLISTMENTS).createIndex(
					{ callUpCode: 1 },
					{
						name: "callUpCode_unique",
						partialFilterExpression: { callUpCode: { $type: "string" } },
						unique: true,
					}
				)
			),
			database.run((db) =>
				db.collection(ENLISTMENTS).createIndex(
					{ callUpHandle: 1 },
					{
						name: "callUpHandle_unique",
						partialFilterExpression: { callUpHandle: { $type: "string" } },
						unique: true,
					}
				)
			),
			database.run((db) =>
				db.collection(ENLISTMENTS).createIndex({ referredBy: 1 })
			),
		],
		(createIndex) => createIndex,
		{ concurrency: "unbounded" }
	);
	if (failed.length > 0) {
		yield* Effect.logWarning(
			`Renown could not create ${failed.length} recruitment drive indexes`
		);
	}
});
