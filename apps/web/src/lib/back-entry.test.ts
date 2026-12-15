import { describe, expect, test } from "bun:test";
import {
	drawerOpenIn,
	drawersIn,
	entryKey,
	type HistoryLike,
	popDrawer,
	pushDrawer,
	readBack,
	type StoreLike,
	writeBack,
} from "@renown/ui/lib/back-entry";

/** A browser history of one tab: a list of entries and the one on show. */
function fakeHistory(first: unknown = null) {
	const entries: unknown[] = [first];
	let at = 0;
	const history: HistoryLike & { at: () => number; size: () => number } = {
		at: () => at,
		back() {
			at = Math.max(0, at - 1);
		},
		pushState(state: unknown) {
			entries.splice(at + 1);
			entries.push(state);
			at = entries.length - 1;
		},
		replaceState(state: unknown) {
			entries[at] = state;
		},
		size: () => entries.length,
		get state() {
			return entries[at];
		},
	};
	const go = (to: number) => {
		at = to;
	};
	return { go, history };
}

function fakeStore(): StoreLike & { map: Map<string, string> } {
	const map = new Map<string, string>();
	return {
		getItem: (key) => map.get(key) ?? null,
		map,
		setItem: (key, value) => {
			map.set(key, value);
		},
	};
}

describe("each history entry has its own key", () => {
	test("an entry without one gets one and keeps the router's state", () => {
		const { history } = fakeHistory({ __NA: true });
		const key = entryKey(history);
		expect(key.length).toBeGreaterThan(4);
		expect(history.state).toEqual({ __NA: true, rnKey: key });
		expect(entryKey(history)).toBe(key);
	});

	test("a new entry gets a new key", () => {
		const { history } = fakeHistory();
		const first = entryKey(history);
		history.pushState(null, "");
		expect(entryKey(history)).not.toBe(first);
	});
});

describe("page state comes back on Back and Forward", () => {
	test("a filter and search text are kept per entry", () => {
		const { go, history } = fakeHistory();
		const store = fakeStore();
		writeBack("items:filter", "hats", store, history);
		writeBack("items:query", "medic", store, history);
		history.pushState(null, "");
		expect(readBack<unknown>("items:filter", store, history)).toBeUndefined();
		writeBack("items:filter", "weapons", store, history);
		go(0);
		expect(readBack<unknown>("items:filter", store, history)).toBe("hats");
		expect(readBack<unknown>("items:query", store, history)).toBe("medic");
		go(1);
		expect(readBack<unknown>("items:filter", store, history)).toBe("weapons");
	});

	test("numbers and objects come back as they were", () => {
		const { history } = fakeHistory();
		const store = fakeStore();
		writeBack("scroll", 1240, store, history);
		writeBack("sort", { by: "level", up: false }, store, history);
		expect(readBack<number>("scroll", store, history)).toBe(1240);
		expect(readBack<unknown>("sort", store, history)).toEqual({
			by: "level",
			up: false,
		});
	});

	test("a full or broken store only forgets", () => {
		const { history } = fakeHistory();
		const broken: StoreLike = {
			getItem: () => "{not json",
			setItem: () => {
				throw new Error("QuotaExceededError");
			},
		};
		expect(() => writeBack("tab", "x", broken, history)).not.toThrow();
		expect(readBack("tab", broken, history)).toBeUndefined();
	});
});

describe("Back closes a phone drawer", () => {
	test("opening adds an entry with the page's key", () => {
		const { history } = fakeHistory({ __NA: true });
		const store = fakeStore();
		writeBack("items:filter", "hats", store, history);
		const key = entryKey(history);
		pushDrawer("d1", history);
		expect(history.size()).toBe(2);
		expect(entryKey(history)).toBe(key);
		expect(drawersIn(history.state)).toEqual(["d1"]);
		// What the page keeps is the same on the drawer's entry.
		expect(readBack<unknown>("items:filter", store, history)).toBe("hats");
	});

	test("Back lands on an entry where the drawer is shut", () => {
		const { history } = fakeHistory();
		pushDrawer("d1", history);
		history.back();
		expect(drawerOpenIn(history.state, "d1")).toBe(false);
	});

	test("a drawer over a drawer: Back closes the top one only", () => {
		const { history } = fakeHistory();
		pushDrawer("d1", history);
		pushDrawer("d2", history);
		expect(drawersIn(history.state)).toEqual(["d1", "d2"]);
		history.back();
		expect(drawerOpenIn(history.state, "d2")).toBe(false);
		expect(drawerOpenIn(history.state, "d1")).toBe(true);
	});

	test("opening twice adds one entry", () => {
		const { history } = fakeHistory();
		pushDrawer("d1", history);
		pushDrawer("d1", history);
		expect(history.size()).toBe(2);
	});

	test("closed by its own button, its entry is taken off", () => {
		const { history } = fakeHistory();
		pushDrawer("d1", history);
		expect(popDrawer("d1", history)).toBe(true);
		expect(history.at()).toBe(0);
	});

	test("after a link moved on, closing leaves history alone", () => {
		const { history } = fakeHistory();
		pushDrawer("d1", history);
		history.pushState({ __NA: true }, "");
		expect(popDrawer("d1", history)).toBe(false);
		expect(history.at()).toBe(2);
	});

	test("odd states read as no drawers", () => {
		expect(drawersIn(null)).toEqual([]);
		expect(drawersIn("x")).toEqual([]);
		expect(drawersIn({ rnDrawers: [1, "a"] })).toEqual(["a"]);
	});
});
