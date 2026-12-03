// UTC calendar days as "YYYY-MM-DD" texts and whole months between them.
// Time never comes from the clock here.

/** A "YYYY-MM-DD" text as 00:00 UTC of that day, or null when it is not one. */
export function parseIsoDay(value: string | null | undefined): Date | null {
	if (!(value && /^\d{4}-\d{2}-\d{2}$/.test(value))) {
		return null;
	}
	const date = new Date(`${value}T00:00:00Z`);
	return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * The same day of the month `months` calendar months on, in UTC. A day past
 * the end of a shorter month becomes its last day (the 31st to the 30th).
 */
export function addMonthsUtc(start: Date, months: number): Date {
	const total = start.getUTCFullYear() * 12 + start.getUTCMonth() + months;
	const year = Math.floor(total / 12);
	const month = total - year * 12;
	const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
	return new Date(Date.UTC(year, month, Math.min(start.getUTCDate(), lastDay)));
}
