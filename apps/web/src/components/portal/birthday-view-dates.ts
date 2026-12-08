// Birthday dates as the Gifts page writes them.

import { MONTH_NAMES } from "@renown/game-data";

export const HOUR = 3_600_000;

export function shortDate(iso: string): string {
	const date = new Date(iso);
	return `${date.getUTCDate()} ${MONTH_NAMES[date.getUTCMonth()]}`;
}
