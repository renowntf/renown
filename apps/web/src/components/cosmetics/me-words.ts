// What the Locker and the Store say about your own cosmetics answer when it
// is not ready: one set of words for both screens.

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

/**
 * True when an item can show its Buy or Equip control. An account without
 * Steam browses only: the purse line ("Link Steam to see it") is the screen's
 * one ask, so no item adds a second.
 */
export function itemActionsShown(state: MeState): boolean {
	return state !== "steam";
}

/** Why an item cannot be bought or worn yet, or null when it can. */
export function lockerRefusal(state: Exclude<MeState, "steam">): string | null {
	switch (state) {
		case "ready":
			return null;
		case "loading":
			return "Your metal is still loading";
		default:
			return "Your locker is unavailable right now";
	}
}
