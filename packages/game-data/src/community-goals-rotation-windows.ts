// Community goals rotation: the stretches a rotation boss runs for. With no
// season passed (the site with no API answer), a season is a calendar month,
// counted from August 2026 for its number, which keys the boss's id and pick
// only. Its label is the month, never that number: the season's name comes
// from the season config. Weeks run Tuesday 00:00 UTC to Tuesday, like the
// weekly contracts.

import { COMMUNITY_WEEK_MS } from "./community-goals-counters";
import type { CommunitySeasonWindow } from "./community-goals-rotation-config";
import { rotationWeekStart } from "./contract-rotation";
import { EVENT_MONTH_NAMES, MONTH_NAMES, toIso, toMs } from "./lib/calendar";

/** With no season passed: number 0 is this month, and each calendar month
 * after it is the next number. */
const SEASON_ANCHOR = { month: 7, number: 0, year: 2026 } as const;

/** The first rotation week, a Tuesday. Weeks are counted from it. */
const FIRST_WEEK = Date.UTC(2026, 7, 4);

/** The calendar month season a moment falls in. */
export function communitySeasonWindowAt(
	now: Date | number | string
): CommunitySeasonWindow {
	const at = new Date(toMs(now));
	const year = at.getUTCFullYear();
	const month = at.getUTCMonth();
	const number =
		SEASON_ANCHOR.number +
		(year - SEASON_ANCHOR.year) * 12 +
		(month - SEASON_ANCHOR.month);
	return {
		endsAt: toIso(Date.UTC(year, month + 1, 1)),
		label: `${EVENT_MONTH_NAMES[month] ?? MONTH_NAMES[month]} ${year}`,
		number,
		startsAt: toIso(Date.UTC(year, month, 1)),
	};
}

/** The rotation week (Tuesday to Tuesday) a moment falls in. */
export function communityWeekWindowAt(now: Date | number | string): {
	endsAt: string;
	index: number;
	startsAt: string;
} {
	const start = rotationWeekStart(toMs(now));
	return {
		endsAt: toIso(start + COMMUNITY_WEEK_MS),
		index: Math.round((start - FIRST_WEEK) / COMMUNITY_WEEK_MS),
		startsAt: toIso(start),
	};
}
