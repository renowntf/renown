// What the Locker and the Store say about your own cosmetics answer when it
// is not ready: one set of words for both screens.

import type { Answer } from "./cosmetics-answer";
import type { BuyAnswer } from "./my-cosmetics";

/** Where your bars and locker stand, for a screen that has no data yet. */
export type MeState = "ready" | "loading" | "steam" | "down";

export function meStateOf(answer: Answer<unknown>): MeState {
	if (answer.status === "ready" || answer.status === "loading") {
		return answer.status;
	}
	return answer.status === "steam" ? "steam" : "down";
}

/** That Mann Co. did not sell `what`, and why when the API said it. */
export function refusedWords(what: string, reason: string | null): string {
	const words = `Mann Co. could not complete ${what}.`;
	if (!reason) {
		return words;
	}
	return `${words} ${reason}${/[.!?]$/.test(reason) ? "" : "."}`;
}

/** What a buy that did not end in "bought" says about your bars. */
export function notBoughtWords(answer: Exclude<BuyAnswer, "bought">): string {
	return answer === "unsure"
		? "Mann Co.'s answer got lost. Try again: the same item is never charged twice."
		: `${refusedWords("that order", answer.refused)} No bars were spent.`;
}

/** The purse line in place of your bars. */
export function purseWords(authenticated: boolean, state: MeState): string {
	if (!authenticated) {
		return "Sign in to see it";
	}
	switch (state) {
		case "loading":
			return "Counting bars";
		case "steam":
			return "Link Steam to see it";
		default:
			return "Bars unavailable";
	}
}

/**
 * The Collector's Book line over its cosmetics chapters while it cannot say
 * what you own, or null once it can. An account without Steam is told to link
 * it (the tab's one ask), never that its backpack "did not open".
 */
export function bookOwnedNote(
	authenticated: boolean,
	state: MeState
): string | null {
	if (!authenticated) {
		return "Sign in with Steam to see what you own. Until then every item here shows as missing.";
	}
	switch (state) {
		case "ready":
			return null;
		case "loading":
			return "Opening your backpack. Until it opens, every item here shows as missing.";
		case "steam":
			return "Link Steam to see what you own. Until then every item here shows as missing.";
		default:
			return "Your backpack did not open, so every item here shows as missing for now.";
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
			return "Your bars are still loading";
		default:
			return "Your locker is unavailable right now";
	}
}
