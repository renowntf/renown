import type { SurgesAnswer } from "@renown/game-data";

// When the lobby asks for the surge plan again (use-surges.ts). The answer
// holds the next 24 hours with their times, and the API says when the plan
// changes, so there is nothing to ask for until the next start or end.

/** After an ask that failed. */
export const SURGES_RETRY_MS = 30_000;
/** The longest wait, so a plan never grows stale on an open tab. */
export const SURGES_LONGEST_MS = 3_600_000;
/** Open tabs ask over this long after a start or end, not all at once. */
export const SURGES_SPREAD_MS = 4000;

/**
 * The wait from the answer to the next ask: just after the running surge
 * ends or the next one starts. `spread` is from 0 to 1, random per tab.
 */
export function nextSurgeAsk(answer: SurgesAnswer, spread: number): number {
	const now = Date.parse(answer.now);
	const waits = [
		answer.active?.endsAt,
		...answer.upcoming.map((surge) => surge.startsAt),
	]
		.map((at) => Date.parse(at ?? "") - now)
		.filter((wait) => wait > 0);
	const soonest = Math.min(...waits, SURGES_LONGEST_MS);
	return Math.round(soonest + 500 + spread * SURGES_SPREAD_MS);
}
