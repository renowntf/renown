// What the Locker and the Store say about your own cosmetics answer when it
// is not ready: one set of words for both screens.

import { steamRequiredLine } from "@renown/game-data";

import type { Answer } from "./cosmetics-answer";

/** Where your metal and locker stand, for a screen that has no data yet. */
export type MeState = "ready" | "loading" | "steam" | "down";

export function meStateOf(answer: Answer<unknown>): MeState {
	if (answer.status === "ready" || answer.status === "loading") {
		return answer.status;
	}
	return answer.status === "steam" ? "steam" : "down";
}

/** The purse line in place of the metal bars. */
export function purseWords(authenticated: boolean, state: MeState): string {
	if (!authenticated) {
		return "Sign in to see it";
	}
	switch (state) {
		case "loading":
			return "Counting metal";
		case "steam":
			return "Link Steam to see it";
		default:
			return "Metal unavailable";
	}
}

/** Why an item cannot be bought or worn yet, or null when it can. */
export function lockerRefusal(state: MeState): string | null {
	switch (state) {
		case "ready":
			return null;
		case "loading":
			return "Your metal is still loading";
		case "steam":
			return steamRequiredLine("locker");
		default:
			return "Your locker is unavailable right now";
	}
}
