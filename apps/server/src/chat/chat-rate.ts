import { CHAT_RATE_LIMITS } from "@renown/game-data";

// How often one merc may post (game-data CHAT_RATE_LIMITS: 1 line per 2 s
// and 6 per 30 s), from the site and in game together. Kept in memory: prod
// runs one API process, and a restart only forgets the last 30 seconds.

/** Above this many remembered mercs the idle ones are dropped. */
const MEMORY = 5000;

const posted = new Map<string, number[]>();

const longest = Math.max(...CHAT_RATE_LIMITS.map((limit) => limit.windowMs));

/** Seconds until the merc may post, or 0 when they may now. */
export function chatWaitSeconds(steamId: string, now: number): number {
	const times = (posted.get(steamId) ?? []).filter((at) => now - at < longest);
	let waitMs = 0;
	for (const limit of CHAT_RATE_LIMITS) {
		const recent = times.filter((at) => now - at < limit.windowMs);
		if (recent.length >= limit.lines) {
			const oldest = recent[recent.length - limit.lines] ?? now;
			waitMs = Math.max(waitMs, oldest + limit.windowMs - now);
		}
	}
	return waitMs > 0 ? Math.ceil(waitMs / 1000) : 0;
}

/** Counts a posted line. */
export function noteChatPost(steamId: string, now: number): void {
	if (posted.size >= MEMORY) {
		for (const [key, times] of posted) {
			if (times.every((at) => now - at >= longest)) {
				posted.delete(key);
			}
		}
	}
	posted.set(steamId, [
		...(posted.get(steamId) ?? []).filter((at) => now - at < longest),
		now,
	]);
}

/** Forgets every count (tests). */
export function forgetChatPosts(): void {
	posted.clear();
}
