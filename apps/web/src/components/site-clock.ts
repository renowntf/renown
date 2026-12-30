// The API's time on this page. A device clock can be minutes off, while the
// ages, end times and queue times the page shows are all the API's. Answers
// that carry the API's time set it (party-request.ts, use-notifications.ts,
// pick/pick-answer.ts). A live match brings its own (liveMatchNow of
// game-data).

import { liveMatchNow } from "@renown/game-data";

/** A wait looks at the clock again this often. */
const LOOK_MS = 60_000;

/** The API's clock minus the device's; null before the first answer. */
let skewMs: number | null = null;

/**
 * What an answer says about the skew. The API read its clock somewhere
 * between the question and the answer, so a skew that fits in there stays:
 * a slow answer does not move the clock.
 * @param held the skew so far
 * @param serverTime the API's time in the answer
 * @param asked when the page asked, by the device
 * @param answered when the answer came, by the device
 */
export function nextSkew(
	held: number | null,
	serverTime: string,
	asked: number,
	answered: number
): number | null {
	const server = Date.parse(serverTime);
	if (Number.isNaN(server)) {
		return held;
	}
	const least = server - answered;
	return held === null
		? least
		: Math.max(least, Math.min(held, server - asked));
}

/** Call it with the question; give what it returns the answer's time. */
export function askSiteTime(): (serverTime: string) => void {
	const asked = Date.now();
	return (serverTime) => {
		skewMs = nextSkew(skewMs, serverTime, asked, Date.now());
	};
}

/** The API's time at a time of the device's clock. */
export function siteTime(deviceNow: number): number {
	return liveMatchNow({ skewMs: skewMs ?? 0 }, deviceNow);
}

/** The API's time now: the device's until the first answer. */
export function siteNow(): number {
	return siteTime(Date.now());
}

/**
 * Runs `then` once the API's clock is at `at`. It looks again on the way, as
 * the API's time can come in after the wait began. Returns how to stop it.
 */
export function atSiteTime(at: number, then: () => void): () => void {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const look = () => {
		const left = at - siteNow();
		if (left <= 0) {
			then();
			return;
		}
		timer = setTimeout(look, Math.min(left, LOOK_MS));
	};
	look();
	return () => clearTimeout(timer);
}

/**
 * Runs `then` once the API's clock is at `at`, and again after every `every`
 * ms until it is stopped: one failed try is not the last.
 */
export function everyFromSiteTime(
	at: number,
	every: number,
	then: () => void
): () => void {
	let timer: ReturnType<typeof setInterval> | undefined;
	const stop = atSiteTime(at, () => {
		timer = setInterval(then, every);
		then();
	});
	return () => {
		stop();
		clearInterval(timer);
	};
}
