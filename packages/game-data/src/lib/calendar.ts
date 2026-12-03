// Time units, month names and UTC day keys the rules share. Time never comes
// from the clock here. Keep this file the same in both worktrees.

export const MINUTE_MS = 60_000;
export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;
export const WEEK_MS = 7 * DAY_MS;

export const MONTH_NAMES = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
] as const;

/** TF2's own event names for the months that have one (0-based months). */
export const EVENT_MONTH_NAMES: Partial<Record<number, string>> = {
	9: "Scream Fortress",
	11: "Smissmas",
};

/** Milliseconds from a Date, a time or an ISO text. */
export function toMs(value: Date | number | string): number {
	if (value instanceof Date) {
		return value.getTime();
	}
	return typeof value === "number" ? value : Date.parse(value);
}

/** The ISO text of a time. */
export function toIso(value: number): string {
	return new Date(value).toISOString();
}

/** "2026-11-30": the UTC day of a time. */
export function isoDay(value: Date | number): string {
	return new Date(value).toISOString().slice(0, 10);
}

/** Whether a time falls on a Saturday or Sunday (UTC), with each day
 * starting at the daily reset hour. */
export function isWeekendDay(value: Date | number, resetHourUtc = 0): boolean {
	const day = new Date(toMs(value) - resetHourUtc * HOUR_MS).getUTCDay();
	return day === 0 || day === 6;
}
