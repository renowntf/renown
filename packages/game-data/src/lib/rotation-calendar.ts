// Day and week numbers the rotations count with, all in UTC. Rotation weeks
// start on Tuesday.

import { DAY_MS } from "./calendar";

/** Days from 1 January 1970 to the first Tuesday of the week numbering. */
const TUESDAY_DAY_INDEX = 5;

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

/** "week-2918": the key of a date's rotation week. */
export function weekKey(date: Date): string {
	return `week-${weeklyIndex(date)}`;
}

/** The item at `index` of a list that repeats forever. */
export function cycleItem<T>(items: readonly T[], index: number): T {
	const item = items[index % items.length];
	if (item === undefined) {
		throw new Error("Rotation cycle cannot be empty");
	}
	return item;
}
