import {
	DEFAULT_TUNABLES,
	dutyDay,
	dutyDayBarsWith,
	dutyPunchXpWith,
	formatBars,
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
// the XP, the day's Australium bars and the star
// day's items.
//
// The write that punches the day also marks its pay as owed (`unpaidDay`), and
// the mark goes once the pay is written. A punch whose pay failed on the way is
// paid by the merc's next punch or by the next read of the card. Every grant is
// keyed by the day, so paying again adds only what is missing.

/** The plugin pays at most this much XP for one grant (birthdays.inc). */
const XP_GRANT_MAX = 1000;

/** Gives a reward grant once per key. */
async function grantOnce(
	db: Db,
	steamId: string,
	key: string,
	grant: Pick<StoredRewardGrant, "bars" | "itemId" | "kind" | "label">,
	now: Date
): Promise<void> {
	await insertOnce(
		db.collection<StoredRewardGrant>(REWARD_GRANTS),
		`${steamId}:${key}`,
		{
			at: now,
			bars: grant.bars,
			itemId: grant.itemId,
			kind: grant.kind,
			label: grant.label,
			source: "daily-duty",
			steamId,
		}
	);
}

/** Gives Australium bars once per key. */
async function grantBarsOnce(
	db: Db,
	steamId: string,
	key: string,
	bars: number,
	now: Date
): Promise<void> {
	await grantOnce(
		db,
		steamId,
		key,
		{
			bars,
			itemId: "australium-bars",
			kind: "bars",
			label: formatBars(bars),
		},
		now
	);
}

/** Pays a punch: the XP, the bars and the items. */
async function payPunch(
	db: Db,
	steamId: string,
	today: number,
	punch: DutyPunch,
	now: Date,
	values: TunableValues
): Promise<void> {
	// In grants the plugin pays whole: a star day's XP is over its cap. The
	// first keeps the day's key.
	const parts = Math.ceil(punch.xp / XP_GRANT_MAX);
	for (let part = 0; part < parts; part++) {
		const key = `duty:${steamId}:${today}`;
		await insertOnce(
			db.collection<StoredXpGrant>(XP_GRANTS),
			part === 0 ? key : `${key}:${part}`,
			{
				createdAt: now,
				label: punch.reward
					? `Daily duty, day ${punch.day}: ${punch.reward.name}`
					: `Daily duty, day ${punch.day}`,
				paidAt: null,
				paidBy: null,
				source: "daily-duty",
				steamId,
				xp: Math.min(XP_GRANT_MAX, punch.xp - part * XP_GRANT_MAX),
			}
		);
	}
	// The day's bars, from the one rule the site prints too (game-data
	// dutyDayBarsWith): the punch's own and a bar star's on top. The grant
	// keys keep their names from before bars, so a day already paid is not
	// paid twice.
	const bars = dutyDayBarsWith(punch.day, values);
	if (bars.daily > 0) {
		await grantBarsOnce(db, steamId, `duty-scrap:${today}`, bars.daily, now);
	}
	if (bars.star > 0) {
		await grantBarsOnce(db, steamId, `duty-star:${today}`, bars.star, now);
	}
	const reward = punch.reward;
	if (!reward) {
		return;
	}
	if (reward.kind === "title") {
		// The title and the nameplate are kept for good; later cards pay the
		// boost only.
		await grantOnce(
			db,
			steamId,
			"title-never-late",
			{
				bars: 0,
				itemId: "title-never-late",
				kind: "title",
				label: "Never Late",
			},
			now
		);
		await grantOnce(
			db,
			steamId,
			"nameplate-time-card",
			{
				bars: 0,
				itemId: "nameplate-time-card",
				kind: "nameplate",
				label: "Time Card nameplate",
			},
			now
		);
	}
}

/**
 * The pocket a punch counted on, as a filter: a reroll spent or given back, a
 * banner planted or a boost started meanwhile makes the punch look again.
 */
function pocketSeen(stored: StoredDailyDuty): Record<string, number | null> {
	return {
		banners: stored.banners ?? null,
		pendingBoostHours: stored.pendingBoostHours ?? null,
		rerolls: stored.rerolls ?? null,
	};
}

/**
 * Pays the punch of `unpaidDay` and takes the mark off. True for the call that
 * took it off, so what counts a punch counts it once.
 */
async function settlePunch(
	db: Db,
	steamId: string,
	unpaidDay: number,
	punch: DutyPunch,
	now: Date,
	values: TunableValues
): Promise<boolean> {
	await payPunch(db, steamId, unpaidDay, punch, now, values);
	const settled = await db
		.collection<StoredDailyDuty>(DAILY_DUTY)
		.updateOne({ _id: steamId, unpaidDay }, { $set: { unpaidDay: null } });
	return settled.modifiedCount === 1;
}

/**
 * Pays the last punch of a stored card when its pay is still owed. The punch
 * when this call settled it, else null.
 */
export async function payOwedPunch(
	db: Db,
	stored: StoredDailyDuty | null,
	now: Date,
	values: TunableValues = DEFAULT_TUNABLES
): Promise<DutyPunch | null> {
	if (typeof stored?.unpaidDay !== "number") {
		return null;
	}
	// Nothing changes the streak between a punch and its pay.
	const day = whole(stored.streak);
	const punch: DutyPunch = {
		day,
		reward: dutyStarOf(day, values),
		slipsSpent: 0,
		xp: dutyPunchXpWith(day, values),
	};
	const { _id: steamId, unpaidDay } = stored;
	return (await settlePunch(db, steamId, unpaidDay, punch, now, values))
		? punch
		: null;
}

/**
 * Punches today's card. A second punch the same day changes nothing and
 * returns null, unless the first one was never paid: then it pays it and
 * returns it. Missed days spend Late Slips first.
 */
export async function punchDailyDuty(
	db: Db,
	steamId: string,
	by: "game" | "site",
	now: Date,
	/** Admin's tunables: XP, bars, star days and pocket caps. */
	values: TunableValues = DEFAULT_TUNABLES
): Promise<DutyPunch | null> {
	const duties = db.collection<StoredDailyDuty>(DAILY_DUTY);
	const today = dutyDay(now);
	const caps = values.dailyDuty;
	for (let attempt = 0; attempt < 3; attempt++) {
		const stored = await duties.findOne({ _id: steamId });
		const duty = stored ?? emptyDuty(steamId, now);
		// Before a new punch writes over the day it is for.
		const owed = await payOwedPunch(db, stored, now, values);
		if (duty.lastDay === today) {
			return owed;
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
			unpaidDay: today,
			updatedAt: now,
		};
		if (stored) {
			// The planted banner and the running boost are not the punch's to write.
			const { _id, bannerArmed: _armed, boostUntil: _boost, ...fields } = next;
			const result = await duties.updateOne(
				{ _id: steamId, lastDay: stored.lastDay, ...pocketSeen(stored) },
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
		return (await settlePunch(db, steamId, today, punch, now, values))
			? punch
			: null;
	}
	return null;
}
