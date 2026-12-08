// Season pass dates: which season's pass is on, the theme it wears, when it
// ends, and the Vintage quality its items take once it is over.

import { DAY_MS, isoDay } from "./lib/calendar";
import { addMonthsUtc, parseIsoDay } from "./lib/utc-days";
import {
	BATTLE_PASS_THEME_IDS,
	type BattlePassDefinition,
	type BattlePassQuality,
	type BattlePassReward,
	type BattlePassSeason,
	type BattlePassThemeId,
} from "./season-pass";
import type { SeasonalThemeSetting } from "./seasonal-themes";

/**
 * The pass a season wears, in the order `resolveSeasonalTheme` uses: the
 * theme Admin pinned ("winter" is Smissmas), else the event the season is
 * named for ("Season 4 · Smissmas 2026"), else the month it starts in.
 */
export function battlePassThemeOf(
	setting: SeasonalThemeSetting | undefined,
	startDate: string,
	label = ""
): BattlePassThemeId {
	switch (setting) {
		case "winter":
			return "smissmas";
		case "halloween":
			return "scream-fortress";
		case "summer":
			return "summer";
		case "foundry":
			return "foundry";
		default: {
			if (/\bsmissmas\b/i.test(label)) {
				return "smissmas";
			}
			if (/\bscream fortress\b/i.test(label)) {
				return "scream-fortress";
			}
			// The month the season starts in, as the schedule names it
			// (October is Scream Fortress, December is Smissmas).
			const month = parseIsoDay(startDate)?.getUTCMonth() ?? -1;
			if (month === 9) {
				return "scream-fortress";
			}
			if (month === 11) {
				return "smissmas";
			}
			return month >= 5 && month <= 7 ? "summer" : "foundry";
		}
	}
}

export function isBattlePassThemeId(
	value: unknown
): value is BattlePassThemeId {
	return (
		typeof value === "string" &&
		(BATTLE_PASS_THEME_IDS as readonly string[]).includes(value)
	);
}

/**
 * The season's last day: its own end date, or one calendar month after the
 * start less a day, as the automated schedule ends a season. A start on the
 * 31st ends on the last day of a shorter month, as the schedule does.
 */
export function battlePassSeasonEnd(
	season: Pick<BattlePassSeason, "endDate" | "startDate">
): string {
	const own = parseIsoDay(season.endDate);
	if (own) {
		return isoDay(own);
	}
	const start = parseIsoDay(season.startDate) ?? new Date(0);
	const next = addMonthsUtc(start, 1);
	return isoDay(new Date(next.getTime() - DAY_MS));
}

/**
 * The season whose pass is on at `now`. A season with its own end date is
 * taken as it is (the API resolved it). One without is the first of a monthly
 * chain, as Engineering's automated schedule runs it: a new season every
 * month, numbered on, "season-N". `seasonId` (from the pass API) picks that
 * season of the chain instead of the month `now` falls in.
 */
export function battlePassSeasonAt(
	season: BattlePassSeason,
	now: Date = new Date(),
	seasonId?: string | null
): BattlePassSeason {
	const anchor = parseIsoDay(season.startDate);
	if (season.endDate || !anchor) {
		return season;
	}
	let index = 0;
	const wanted = seasonId ? /^season-(\d+)$/.exec(seasonId) : null;
	if (wanted) {
		index = Math.max(0, Number(wanted[1]) - season.number);
	} else {
		index =
			(now.getUTCFullYear() - anchor.getUTCFullYear()) * 12 +
			(now.getUTCMonth() - anchor.getUTCMonth());
		if (index > 0 && addMonthsUtc(anchor, index).getTime() > now.getTime()) {
			index--;
		}
		index = Math.max(0, index);
	}
	if (index === 0) {
		return season;
	}
	const number = season.number + index;
	return {
		id: `season-${number}`,
		number,
		// A later season of the chain keeps the saved season's pass length.
		...(season.passLevels === undefined
			? {}
			: { passLevels: season.passLevels }),
		startDate: isoDay(addMonthsUtc(anchor, index)),
		theme: season.theme,
	};
}

/** Whole days left in the season, counting today; 0 once it is over. */
export function battlePassDaysLeft(
	pass: Pick<BattlePassDefinition, "endDate">,
	now: Date = new Date()
): number {
	const end = parseIsoDay(pass.endDate);
	if (!end) {
		return 0;
	}
	const closes = end.getTime() + DAY_MS;
	return Math.max(0, Math.ceil((closes - now.getTime()) / DAY_MS));
}

/** True once the season is over: its items are Vintage from then on. */
export function isBattlePassOver(
	pass: Pick<BattlePassDefinition, "endDate">,
	now: Date = new Date()
): boolean {
	return battlePassDaysLeft(pass, now) === 0;
}

/** The quality a reward shows: Vintage after its season, its own before. */
export function battlePassRewardQuality(
	reward: Pick<BattlePassReward, "quality" | "season">,
	seasonOver: boolean
): BattlePassQuality {
	return seasonOver && reward.season ? "vintage" : reward.quality;
}
