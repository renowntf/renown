import { describe, expect, test } from "bun:test";
import {
	type HistoryLike,
	readBack,
	type StoreLike,
	writeBack,
} from "@renown/ui/lib/back-entry";

import { dropHeadsHash, dropItemsParam, putItemsHash } from "./items-address";

// A tab or a filter picked inside Items changes the address in place. What
// the page kept on its history entry must still be there for Back.

/** One history entry with its address, and the tab's storage. */
function openAt(hash: string, search = "?trade=1") {
	let state: unknown = { rnDrawers: ["example"] };
	const location = { hash, pathname: "/items", search };
	const history: HistoryLike = {
		pushState: () => undefined,
		replaceState(marks: unknown, _title: string, url?: string | URL | null) {
			state = marks;
			if (url) {
				const next = new URL(String(url), "https://renown.test");
				location.hash = next.hash;
				location.search = next.search;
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

	test("a trade link that was followed leaves the address", () => {
		const { history, location, store } = openAt("#trade", "?trade=1&from=mail");
		dropItemsParam("trade", history, location);
		expect(location.search).toBe("?from=mail");
		expect(location.hash).toBe("#trade");
		expect(readBack<string>("items:query", store, history)).toBe("example");
		dropItemsParam("from", history, location);
		expect(location.search).toBe("");
		const before = history.state;
		dropItemsParam("trade", history, location);
		expect(history.state).toBe(before);
	});
});
