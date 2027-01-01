import {
	afterMissedDay,
	DEFAULT_TUNABLES,
	type DailyDuty,
	type DutyStreakReward,
	dutyDay,
	dutyStarWith,
	type TunableValues,
} from "@renown/game-data";

import { whole } from "./lib/stored-values";

// The daily duty card itself (daily-duty-store.ts): the stored document, the
// answers built from it, and the pure rules for missed days and star days.

export const DAILY_DUTY = "renown_daily_duty";
/** The Squad Banners that flew, keyed serverId:runId:steamId. A plugin that
 *  does not say what it raised has one per mission, keyed serverId:runId. */
export const SQUAD_BANNERS = "renown_squad_banners";

/** A boost of more than this is not believed (two 48 hour stars at most). */
export const BOOST_HOURS_MAX = 96;
export const HOUR = 3_600_000;

/** What a Contract Reroll, a Squad Banner and the double XP waiting are. */
export interface StoredDailyDuty {
	/** The Steam id. */
	_id: string;
	banners: number;
	/** A banner planted on the site, waiting for the merc's next mission. */
	bannerArmed?: boolean;
	/** The key (SQUAD_BANNERS) of the last banner a game server raised. */
	bannerFlew?: string;
	best: number;
	/** When the running double XP ends, or null. */
	boostUntil: Date | null;
	/** The UTC day number of the last punch, or -1. */
	lastDay: number;
	/** How the last punch came. */
	lastBy: "game" | "site";
	/** Double XP hours earned on a star day, started by the next mission. */
	pendingBoostHours: number;
	/** Rerolls taken out of `rerolls` that a swap still has to spend or give
	 *  back, one per attempt (contract-rotation-reroll.ts). */
	rerollHolds?: string[];
	rerolls: number;
	/** The keys of rerolls paid into the pocket from elsewhere (the season
	 *  pass), so each is added once (addDutyRerolls). */
	rerollsPaid?: string[];
	slips: number;
	/** Days in a row ending on `lastDay`. */
	streak: number;
	total: number;
	/** The UTC day of a punch whose pay is still owed, else null. Missing on a
	 *  card last punched before this field: that punch counts as paid. */
	unpaidDay?: number | null;
	updatedAt: Date;
}

/** What one punch paid, for the answer and for chat in game. */
export interface DutyPunch {
	/** The streak day this punch made. */
	day: number;
	/** The star reward of that day, if it was a star day. */
	reward: DutyStreakReward | null;
	/** Late Slips spent on missed days to keep the streak. */
	slipsSpent: number;
	xp: number;
}

/** What a sync answer tells the game server about a merc's daily duty. */
export interface DutySyncNews {
	/** When the daily duty double XP ends, in Unix seconds, or 0. */
	boostUntil: number;
	/** True when the merc's planted Squad Banner can fly in this mission:
	 *  everybody in it earns more XP. */
	banner: boolean;
	/** Set when this sync punched today's card. */
	punched: { day: number; reward: string | null } | null;
}

export type DutyRefusal = { error: string; status: 409 };

export function emptyDuty(steamId: string, now: Date): StoredDailyDuty {
	return {
		_id: steamId,
		banners: 0,
		best: 0,
		boostUntil: null,
		lastBy: "site",
		lastDay: -1,
		pendingBoostHours: 0,
		rerolls: 0,
		slips: 0,
		streak: 0,
		total: 0,
		updatedAt: now,
	};
}

export function validDate(value: unknown): Date | null {
	return value instanceof Date && !Number.isNaN(value.getTime()) ? value : null;
}

/** The end of the double XP still running at `now`, or null. */
export function runningBoostEnd(boostUntil: unknown, now: Date): Date | null {
	const boost = validDate(boostUntil);
	return boost && boost.getTime() > now.getTime() ? boost : null;
}

/**
 * The streak and slips as of today, before any punch: every day missed since
 * the last punch spends a Late Slip or ends the streak. Pure, so a read
 * shows what a punch would find without writing.
 */
export function dutyAsOf(
	stored: Pick<StoredDailyDuty, "lastDay" | "slips" | "streak">,
	today: number,
	values: TunableValues = DEFAULT_TUNABLES
): { slips: number; slipsSpent: number; streak: number } {
	let streak = whole(stored.streak);
	let slips = Math.min(whole(stored.slips), values.dailyDuty.maxSlips);
	const before = slips;
	if (stored.lastDay < 0 || stored.lastDay >= today - 1) {
		return { slips, slipsSpent: 0, streak: stored.lastDay < 0 ? 0 : streak };
	}
	const missed = today - 1 - stored.lastDay;
	// Past the slips held the streak is gone, however many more days passed.
	for (let day = 0; day < Math.min(missed, before + 1) && streak > 0; day++) {
		({ slips, streak } = afterMissedDay(streak, slips));
	}
	if (streak === 0) {
		// A streak that ended did not need the slips it would have spent.
		return { slips: before, slipsSpent: 0, streak: 0 };
	}
	return { slips, slipsSpent: before - slips, streak };
}

/** The card as the API answers it. */
export function dutyAnswer(
	stored: StoredDailyDuty | null,
	now: Date,
	values: TunableValues = DEFAULT_TUNABLES
): DailyDuty {
	const today = dutyDay(now);
	const duty = stored ?? emptyDuty("", now);
	const asOf = dutyAsOf(duty, today, values);
	const boost = runningBoostEnd(duty.boostUntil, now);
	const punchedToday = duty.lastDay === today;
	return {
		bannerPlanted: duty.bannerArmed === true,
		banners: Math.min(whole(duty.banners), values.dailyDuty.maxBanners),
		best: Math.max(whole(duty.best), asOf.streak),
		boostUntil: boost ? boost.toISOString() : null,
		rerolls: Math.min(whole(duty.rerolls), values.dailyDuty.maxRerolls),
		slips: asOf.slips,
		streak: asOf.streak,
		today: punchedToday,
		todayBy: punchedToday ? duty.lastBy : null,
		total: whole(duty.total),
	};
}

/** The star reward a streak day pays, on every card. */
export function dutyStarOf(
	streakDay: number,
	values: TunableValues = DEFAULT_TUNABLES
): DutyStreakReward | null {
	return dutyStarWith(streakDay, values);
}

/** What a star day adds to the duty document itself. */
export function starPocket(
	reward: DutyStreakReward | null,
	values: TunableValues
): {
	banners: number;
	boostHours: number;
	rerolls: number;
	slips: number;
} {
	const pocket = { banners: 0, boostHours: 0, rerolls: 0, slips: 0 };
	switch (reward?.kind) {
		case "reroll":
			pocket.rerolls = 1;
			break;
		case "slip":
			pocket.slips = 1;
			break;
		case "banner":
			pocket.banners = 1;
			break;
		case "boost":
			pocket.boostHours = values.dailyDuty.boostHours;
			break;
		case "title":
			pocket.boostHours = values.dailyDuty.cardBoostHours;
			break;
		default:
			break;
	}
	return pocket;
}
