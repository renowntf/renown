import { describe, expect, test } from "bun:test";
import {
	entryKey,
	entryMarks,
	type HistoryLike,
	readBack,
	type StoreLike,
	writeBack,
} from "@renown/ui/lib/back-entry";

/** A browser history of one tab: a list of entries and the one on show. */
function fakeHistory(first: unknown = null) {
	const entries: unknown[] = [first];
	let at = 0;
	const history: HistoryLike = {
		pushState(state: unknown) {
			entries.splice(at + 1);
			entries.push(state);
			at = entries.length - 1;
		},
		replaceState(state: unknown) {
			entries[at] = state;
		},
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

describe("an address changed in place keeps what the entry holds", () => {
	test("its key and the drawers open on it, and nothing of the router's", () => {
		const { history } = fakeHistory({ __NA: true, rnDrawers: ["a"] });
		const key = entryKey(history);
		expect(entryMarks(history)).toEqual({ rnDrawers: ["a"], rnKey: key });
	});

	test("an entry with nothing on it gives nothing", () => {
		expect(entryMarks(fakeHistory().history)).toEqual({});
	});
});
