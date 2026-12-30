// The address of Items while it is open: /items#book, /items#heads and the
// rest. A change in place keeps what the history entry holds, so Back still
// finds the filter, the search and the sheet.

import { entryMarks, type HistoryLike } from "@renown/ui/lib/back-entry";

/** The backpack with only the robot heads. */
export const HEADS_HASH = "#heads";

type Address = Pick<Location, "hash" | "pathname" | "search">;

/** Writes another hash, or none, on the page that is open. */
export function putItemsHash(
	hash: string,
	history: HistoryLike = window.history,
	location: Address = window.location
): void {
	history.replaceState(
		entryMarks(history),
		"",
		`${location.pathname}${location.search}${hash}`
	);
}

/** A filter picked by hand counts from now on. The address would put the
 * Heads filter back on a reload. */
export function dropHeadsHash(
	history: HistoryLike = window.history,
	location: Address = window.location
): void {
	if (location.hash === HEADS_HASH) {
		putItemsHash("", history, location);
	}
}

/** Takes one word out of the address, such as a trade link that was followed.
 * The other words and the hash stay. */
export function dropItemsParam(
	name: string,
	history: HistoryLike = window.history,
	location: Address = window.location
): void {
	const params = new URLSearchParams(location.search);
	if (!params.has(name)) {
		return;
	}
	params.delete(name);
	const rest = params.toString();
	history.replaceState(
		entryMarks(history),
		"",
		`${location.pathname}${rest ? `?${rest}` : ""}${location.hash}`
	);
}
