import { isRecord } from "./lib/numbers";

/**
 * Whether a site account is banned at `now`. Better Auth clears `banned` only
 * at the next sign-in, so a timed ban that ran out can still say true.
 */
export function isBannedNow(user: unknown, now: Date | number): boolean {
	if (!isRecord(user) || user.banned !== true) {
		return false;
	}
	const ends = user.banExpires;
	if (ends === null || ends === undefined) {
		return true;
	}
	const at =
		ends instanceof Date || typeof ends === "string" || typeof ends === "number"
			? new Date(ends).getTime()
			: Number.NaN;
	// An end nobody can read does not end the ban.
	return Number.isNaN(at) || at > Number(now);
}
