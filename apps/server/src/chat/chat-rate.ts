import {
	CHAT_ADDRESS_RATE_LIMITS,
	CHAT_RATE_LIMITS,
	CHAT_REPORT_RATE_LIMITS,
	type ChatRateLimits,
} from "@renown/game-data";

// How often chat takes a line or a report (game-data chat.ts and
// chat-moderation.ts): per merc, from the site and in game together, per
// network address, and per reporter. Kept in memory: prod runs one API
// process, and a restart only forgets the last window.

/** Above this many remembered keys the idle ones are dropped. */
const MEMORY = 5000;

export interface RateWindow {
	/** Forgets every count (tests). */
	forget(): void;
	/** Takes back the count `note` made at `at`: it was refused after all. */
	giveBack(key: string, at: number): void;
	/** Counts one line or report of `key`. */
	note(key: string, now: number): void;
	/** Seconds until `key` may go again, or 0 when it may now. */
	waitSeconds(key: string, now: number): number;
}

export function createRateWindow(limits: ChatRateLimits): RateWindow {
	const noted = new Map<string, number[]>();
	const longest = Math.max(...limits.map((limit) => limit.windowMs));
	const recentOf = (key: string, now: number) =>
		(noted.get(key) ?? []).filter((at) => now - at < longest);
	return {
		forget: () => noted.clear(),
		giveBack(key, at) {
			const times = noted.get(key) ?? [];
			const index = times.lastIndexOf(at);
			if (index >= 0) {
				noted.set(key, times.toSpliced(index, 1));
			}
		},
		note(key, now) {
			if (noted.size >= MEMORY) {
				for (const [other, times] of noted) {
					if (times.every((at) => now - at >= longest)) {
						noted.delete(other);
					}
				}
			}
			noted.set(key, [...recentOf(key, now), now]);
		},
		waitSeconds(key, now) {
			const times = recentOf(key, now);
			let waitMs = 0;
			for (const limit of limits) {
				const recent = times.filter((at) => now - at < limit.windowMs);
				if (recent.length >= limit.lines) {
					const oldest = recent[recent.length - limit.lines] ?? now;
					waitMs = Math.max(waitMs, oldest + limit.windowMs - now);
				}
			}
			return waitMs > 0 ? Math.ceil(waitMs / 1000) : 0;
		},
	};
}

/** Lines per merc, keyed by Steam ID. */
export const chatPostRate = createRateWindow(CHAT_RATE_LIMITS);
/** Lines per network address, whoever wrote them. */
export const chatAddressRate = createRateWindow(CHAT_ADDRESS_RATE_LIMITS);
/** Reports per merc, keyed by Steam ID. */
export const chatReportRate = createRateWindow(CHAT_REPORT_RATE_LIMITS);

/** One count to take: a key in one of the windows. */
export interface RatePlace {
	key: string;
	window: RateWindow;
}

/**
 * Counts one line or report in every window at once, or answers how many
 * seconds to wait and counts nothing. The check and the count are one step
 * with nothing awaited between them, so requests sent at the same moment
 * cannot all pass the check before any of them is counted. `giveBack`
 * returns the places when the line is refused for another reason later.
 */
export function takeRatePlaces(
	places: readonly RatePlace[],
	now: number
): { giveBack(): void } | { waitSeconds: number } {
	const waitSeconds = Math.max(
		0,
		...places.map(({ key, window }) => window.waitSeconds(key, now))
	);
	if (waitSeconds > 0) {
		return { waitSeconds };
	}
	for (const { key, window } of places) {
		window.note(key, now);
	}
	return {
		giveBack() {
			for (const { key, window } of places) {
				window.giveBack(key, now);
			}
		},
	};
}

/** Forgets every count (tests). */
export function forgetChatRates(): void {
	chatPostRate.forget();
	chatAddressRate.forget();
	chatReportRate.forget();
}
