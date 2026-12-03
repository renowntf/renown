// Birthday dates as the Gifts page writes them.

import { MONTH_NAMES } from "@renown/game-data";

export const HOUR = 3_600_000;

/** 31 as "31st". */
export function nth(value: number): string {
	const tens = value % 100;
	if (tens >= 11 && tens <= 13) {
		return `${value}th`;
	}
	const suffix = ["th", "st", "nd", "rd"][value % 10] ?? "th";
	return `${value}${suffix}`;
}

export function shortDate(iso: string): string {
	const date = new Date(iso);
	return `${date.getUTCDate()} ${MONTH_NAMES[date.getUTCMonth()]}`;
}
