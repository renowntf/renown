import { describe, expect, test } from "bun:test";
import {
	type HistoryLike,
	readBack,
	type StoreLike,
	writeBack,
} from "@renown/ui/lib/back-entry";

import { dropHeadsHash, putItemsHash } from "./items-address";

// A tab or a filter picked inside Items changes the address in place. What
// the page kept on its history entry must still be there for Back.

/** One history entry with its address, and the tab's storage. */
function openAt(hash: string) {
	let state: unknown = { rnDrawers: ["example"] };
	const location = { hash, pathname: "/items", search: "?trade=1" };
	const history: HistoryLike = {
		pushState: () => undefined,
		replaceState(next: unknown, _title: string, url?: string | URL | null) {
			state = next;
			if (url) {
				location.hash = new URL(String(url), "https://renown.test").hash;
			}
		},
		get state() {
			return state;
		},
	};
	const map = new Map<string, string>();
	const store: StoreLike = {
		getItem: (key) => map.get(key) ?? null,
		setItem: (key, value) => {
			map.set(key, value);
		},
	};
	writeBack("items:query", "example", store, history);
	return { history, location, store };
}

describe("the address of Items", () => {
	test("another page of Items keeps what its entry holds", () => {
		const { history, location, store } = openAt("");
		putItemsHash("#book", history, location);
		expect(location.hash).toBe("#book");
		expect(readBack<string>("items:query", store, history)).toBe("example");
		expect(history.state).toMatchObject({ rnDrawers: ["example"] });
	});

	test("a filter picked on /items#heads takes the hash away", () => {
		const { history, location, store } = openAt("#heads");
		dropHeadsHash(history, location);
		expect(location.hash).toBe("");
		expect(readBack<string>("items:query", store, history)).toBe("example");
	});

	test("a filter leaves every other address alone", () => {
		const { history, location } = openAt("#book");
		const before = history.state;
		dropHeadsHash(history, location);
		expect(location.hash).toBe("#book");
		expect(history.state).toBe(before);
	});
});
