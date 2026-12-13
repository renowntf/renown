// Day and week numbers the rotations count with, all in UTC. Rotation weeks
// start on Tuesday 00:00 UTC. This file is the one definition of that week:
// playlists, weekly operations, community goal weeks, the contract periods
// the API pays by and the site's countdowns all count from it. The plugin
// keeps the same number as RENOWN_WEEK_START_DAY (contracts_progress.inc).

import { DAY_MS } from "./calendar";

/** Days from 1 January 1970 (a Thursday) to the first Tuesday of the week
 *  numbering. */
export const TUESDAY_DAY_INDEX = 5;

/**
 * The hour (UTC) the playlists turn over: 09:00 UTC, 5 pm in Singapore. A
 * daily playlist runs from 09:00 UTC to 09:00 UTC, a weekly one from Tuesday
 * 09:00 UTC (playlist-window-bounds.ts). Contracts still count whole UTC
 * days and weeks from Tuesday 00:00 UTC.
 */
export const ROTATION_RESET_HOUR_UTC = 9;

/** The UTC weekday (Date#getUTCDay) weeks start on: 2, Tuesday. */
export const WEEK_START_UTC_DAY = new Date(
	TUESDAY_DAY_INDEX * DAY_MS
).getUTCDay();

/** The UTC day number of a date. */
export function dayIndex(date: Date): number {
	return Math.floor(
		Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) /
			DAY_MS
	);
}

/** The Tuesday-to-Monday week number of a date. */
export function weeklyIndex(date: Date): number {
	return Math.floor((dayIndex(date) - TUESDAY_DAY_INDEX) / 7);
}

/** 00:00 UTC of the Tuesday the week of `date` started on, in ms. */
export function weekStartMs(date: Date): number {
	return (weeklyIndex(date) * 7 + TUESDAY_DAY_INDEX) * DAY_MS;
}

/** "week-2918": the key of a date's rotation week. */
export function weekKey(date: Date): string {
	return `week-${weeklyIndex(date)}`;
}

/**
 * The number a weekly contract's period has, in the plugin's saved progress
 * and in the API's payout keys: the rotation week, counted one higher than
 * weeklyIndex. Weekly contracts used to run Thursday to Wednesday, numbered
 * by whole weeks since 1 January 1970. Counted this way, a week keeps the
 * number its Thursday had then, so progress and payouts from Thursday to
 * Monday carry over unchanged, and no number is one an earlier week used.
 */
export function contractWeekNumber(date: Date): number {
	return weeklyIndex(date) + 1;
}

/** The item at `index` of a list that repeats forever. */
export function cycleItem<T>(items: readonly T[], index: number): T {
	const item = items[index % items.length];
	if (item === undefined) {
		throw new Error("Rotation cycle cannot be empty");
	}
	return item;
}
