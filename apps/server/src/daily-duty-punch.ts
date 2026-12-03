import {
	DEFAULT_TUNABLES,
	dutyDay,
	dutyPunchXpWith,
	type TunableValues,
} from "@renown/game-data";
import type { Db } from "mongodb";

import {
	REWARD_GRANTS,
	type StoredRewardGrant,
	type StoredXpGrant,
	XP_GRANTS,
} from "./birthday-store";
import {
	BOOST_HOURS_MAX,
	DAILY_DUTY,
	type DutyPunch,
	dutyAsOf,
	dutyStarOf,
	emptyDuty,
	type StoredDailyDuty,
	starPocket,
	validDate,
} from "./daily-duty-model";
import { insertOnce } from "./lib/mongo-once";
import { whole } from "./lib/stored-values";

// Punching the daily duty card (daily-duty-store.ts) and paying the punch:
// the XP owed to the next sync, the day's Scrap and the star day's items.

/** Gives a reward grant once per key. */
async function grantOnce(
	db: Db,
	steamId: string,
	key: string,
	grant: Pick<StoredRewardGrant, "itemId" | "kind" | "label" | "refined"> & {
		scrap?: number;
	},
	now: Date
): Promise<void> {
	await insertOnce(
		db.collection<StoredRewardGrant & { scrap?: number }>(REWARD_GRANTS),
		`${steamId}:${key}`,
		{
			at: now,
			itemId: grant.itemId,
			kind: grant.kind,
			label: grant.label,
			refined: grant.refined,
			scrap: grant.scrap ?? 0,
			source: "daily-duty",
			steamId,
		}
	);
}

/** Pays a punch: the XP owed to the next sync, the metal and the items. */
async function payPunch(
	db: Db,
	steamId: string,
	today: number,
	punch: DutyPunch,
	now: Date,
	values: TunableValues
): Promise<void> {
	await insertOnce(
		db.collection<StoredXpGrant>(XP_GRANTS),
		`duty:${steamId}:${today}`,
		{
			createdAt: now,
			label: punch.reward
				? `Daily duty, day ${punch.day}: ${punch.reward.name}`
				: `Daily duty, day ${punch.day}`,
			paidAt: null,
			paidBy: null,
			source: "daily-duty",
			steamId,
			xp: punch.xp,
		}
	);
	// One Scrap Metal a day. Scrap counts in ninths of a Refined.
	const scrap = values.dailyDuty.punchScrap;
	if (scrap > 0) {
		await grantOnce(
			db,
			steamId,
			`duty-scrap:${today}`,
			{
				itemId: "scrap-metal",
				kind: "metal",
				label: `${scrap} Scrap Metal`,
				refined: 0,
				scrap,
			},
			now
		);
	}
	const reward = punch.reward;
	if (!reward) {
		return;
	}
	if (reward.kind === "metal") {
		// "1 Reclaimed Metal" is three Scrap; "2 Refined Metal" is two Refined.
		const reclaimed = /Reclaimed/i.test(reward.reward);
		const refined = reclaimed ? 0 : Number.parseInt(reward.reward, 10) || 0;
		await grantOnce(
			db,
			steamId,
			`duty-star:${today}`,
			{
				itemId: reclaimed ? "reclaimed-metal" : "refined-metal",
				kind: "metal",
				label: reward.reward,
				refined,
				scrap: reclaimed ? 3 : 0,
			},
			now
		);
	}
	if (reward.kind === "title") {
		// The title and the nameplate are kept for good; later cards pay the
		// boost only.
		await grantOnce(
			db,
			steamId,
			"title-never-late",
			{
				itemId: "title-never-late",
				kind: "title",
				label: "Never Late",
				refined: 0,
			},
			now
		);
		await grantOnce(
			db,
			steamId,
			"nameplate-time-card",
			{
				itemId: "nameplate-time-card",
				kind: "nameplate",
				label: "Time Card nameplate",
				refined: 0,
			},
			now
		);
	}
}

/**
 * Punches today's card. A second punch the same day changes nothing and
 * returns null. Missed days spend Late Slips first.
 */
export async function punchDailyDuty(
	db: Db,
	steamId: string,
	by: "game" | "site",
	now: Date,
	/** Admin's tunables: XP, scrap, star days and pocket caps. */
	values: TunableValues = DEFAULT_TUNABLES
): Promise<DutyPunch | null> {
	const duties = db.collection<StoredDailyDuty>(DAILY_DUTY);
	const today = dutyDay(now);
	const caps = values.dailyDuty;
	for (let attempt = 0; attempt < 3; attempt++) {
		const stored = await duties.findOne({ _id: steamId });
		const duty = stored ?? emptyDuty(steamId, now);
		if (duty.lastDay === today) {
			return null;
		}
		const asOf = dutyAsOf(duty, today, values);
		const streak = asOf.streak + 1;
		const reward = dutyStarOf(streak, values);
		const pocket = starPocket(reward, values);
		const next: StoredDailyDuty = {
			_id: steamId,
			bannerArmed: duty.bannerArmed === true,
			banners: Math.min(whole(duty.banners) + pocket.banners, caps.maxBanners),
			best: Math.max(whole(duty.best), streak),
			boostUntil: validDate(duty.boostUntil),
			lastBy: by,
			lastDay: today,
			pendingBoostHours: Math.min(
				whole(duty.pendingBoostHours) + pocket.boostHours,
				BOOST_HOURS_MAX
			),
			rerolls: Math.min(whole(duty.rerolls) + pocket.rerolls, caps.maxRerolls),
			slips: Math.min(asOf.slips + pocket.slips, caps.maxSlips),
			streak,
			total: whole(duty.total) + 1,
			updatedAt: now,
		};
		if (stored) {
			const { _id, ...fields } = next;
			const result = await duties.updateOne(
				{ _id: steamId, lastDay: stored.lastDay },
				{ $set: fields }
			);
			if (result.modifiedCount !== 1) {
				continue;
			}
		} else {
			try {
				await duties.insertOne(next);
			} catch (error) {
				if ((error as { code?: unknown })?.code === 11_000) {
					continue;
				}
				throw error;
			}
		}
		const punch: DutyPunch = {
			day: streak,
			reward,
			slipsSpent: asOf.slipsSpent,
			xp: dutyPunchXpWith(streak, values),
		};
		await payPunch(db, steamId, today, punch, now, values);
		return punch;
	}
	return null;
}
