// The invite link of a party (?party=CODE) while it waits for an answer: kept
// in the tab's storage through a Steam sign-in, and taken off the address
// once the player can answer it.

import type { PartyAnswer } from "./party-request";
import { searchWithoutParty } from "./party-roster";

/** Where an invite link waits while a guest signs in with Steam. */
const LINK_STORAGE_KEY = "renown.party-link";

/** The invite code kept in this tab, or null. */
export function readStoredLink(): string | null {
	try {
		return window.sessionStorage.getItem(LINK_STORAGE_KEY);
	} catch {
		return null;
	}
}

/** Keeps an invite code in this tab, or forgets it (null). */
export function storeLink(code: string | null) {
	try {
		if (code) {
			window.sessionStorage.setItem(LINK_STORAGE_KEY, code);
		} else {
			window.sessionStorage.removeItem(LINK_STORAGE_KEY);
		}
	} catch {
		// Private windows can refuse storage. The link in the address bar stays.
	}
}

/** Takes ?party= off the address without a new history entry. */
export function dropLinkFromAddress() {
	const { hash, pathname, search } = window.location;
	const rest = searchWithoutParty(search);
	if (rest !== search) {
		window.history.replaceState(
			window.history.state,
			"",
			`${pathname}${rest}${hash}`
		);
	}
}

/**
 * Answers the kept invite link: `join` asks the API to let the player in,
 * null is a No thanks. True when the link is done with. A join refused for
 * now (a queue, a full party, no connection) keeps it for another try; only
 * a 404 says that no party has the code.
 */
export async function answerStoredLink(
	join: (() => Promise<PartyAnswer>) | null
): Promise<boolean> {
	const answer = await join?.();
	if (answer?.kind === "refused" && answer.httpStatus !== 404) {
		return false;
	}
	storeLink(null);
	dropLinkFromAddress();
	return true;
}

/** Puts text on the clipboard; false where the browser refuses. */
export async function copyText(value: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(value);
		return true;
	} catch {
		return false;
	}
}
