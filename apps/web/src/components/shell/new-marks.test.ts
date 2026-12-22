import { describe, expect, test } from "bun:test";

import { EMPTY_NEW, publishScope, seeThings } from "./new-marks-state";
import {
	type Marks,
	marked,
	SETTLED,
	tabHoldsNew,
	tabMarked,
	tabMarkKey,
} from "./new-marks";
import { TABS, type TabEntry } from "./tabs";

function marksOf(
	state: typeof EMPTY_NEW,
	seen: readonly string[] | null = [SETTLED],
	waiting: readonly string[] = []
): Marks {
	const known: Record<string, ReadonlySet<string>> = {};
	for (const [scope, list] of Object.entries(state.known)) {
		known[scope] = new Set(list);
	}
	return {
		fresh: new Set(state.fresh),
		known,
		seen: seen === null ? null : new Set(seen),
		waiting: new Set(waiting),
	};
}

function tab(id: TabEntry["id"]): TabEntry {
	const entry = TABS.find((candidate) => candidate.id === id);
	if (!entry) {
		throw new Error(`no tab ${id}`);
	}
	return entry;
}

const ALL_SEEN = [
	SETTLED,
	...TABS.map((entry) => tabMarkKey(entry)).filter(
		(key): key is string => key !== null
	),
];

describe("tab marks", () => {
	test("Play never wears a mark", () => {
		expect(tabMarkKey(tab("portal"))).toBeNull();
		expect(tabMarked(marksOf(EMPTY_NEW), tab("portal"))).toBe(false);
	});

	test("a tab that came later is marked; once opened it is not", () => {
		const loadout = tab("loadout");
		expect(tabMarked(marksOf(EMPTY_NEW), loadout)).toBe(true);
		expect(tabMarked(marksOf(EMPTY_NEW, ALL_SEEN), loadout)).toBe(false);
	});

	test("on a first visit no tab is marked", () => {
		for (const entry of TABS) {
			expect(tabMarked(marksOf(EMPTY_NEW, []), entry)).toBe(false);
			expect(tabMarked(marksOf(EMPTY_NEW, ["tab:pass"]), entry)).toBe(false);
		}
	});

	test("before the browser reads the seen list, nothing is marked", () => {
		expect(tabMarked(marksOf(EMPTY_NEW, null), tab("loadout"))).toBe(false);
	});

	test("a new contract marks Contracts until the merc looks at it", () => {
		let state = publishScope(EMPTY_NEW, "orders", ["order-1"]);
		state = publishScope(state, "orders", ["order-1", "order-2"]);
		const contracts = tab("contracts");
		expect(tabHoldsNew(marksOf(state, ALL_SEEN), "contracts")).toBe(true);
		expect(tabMarked(marksOf(state, ALL_SEEN), contracts)).toBe(true);
		// Not on the other tabs.
		expect(tabMarked(marksOf(state, ALL_SEEN), tab("shop"))).toBe(false);
		state = seeThings(state, ["order-2"]);
		expect(tabMarked(marksOf(state, ALL_SEEN), contracts)).toBe(false);
	});

	test("Items holds new things from the backpack and the Book", () => {
		let state = publishScope(EMPTY_NEW, "book:stamps", []);
		state = publishScope(state, "book:stamps", ["stamp-a"]);
		expect(tabHoldsNew(marksOf(state, ALL_SEEN), "inventory")).toBe(true);
		expect(tabHoldsNew(marksOf(state, ALL_SEEN), "loadout")).toBe(false);
	});

	test("a new cosmetic marks the Loadout, a new good the Store", () => {
		let state = publishScope(EMPTY_NEW, "cosmetics", []);
		state = publishScope(state, "store", ["store-a"]);
		state = publishScope(state, "cosmetics", ["cosmetic-hat"]);
		state = publishScope(state, "store", ["store-a", "store-b"]);
		const marks = marksOf(state, ALL_SEEN);
		expect(tabMarked(marks, tab("loadout"))).toBe(true);
		expect(tabMarked(marks, tab("shop"))).toBe(true);
		expect(tabMarked(marks, tab("contracts"))).toBe(false);
	});

	test("what waits marks its tab even when it was opened", () => {
		expect(tabMarked(marksOf(EMPTY_NEW, ALL_SEEN, ["pass"]), tab("pass"))).toBe(
			true
		);
		expect(
			tabMarked(marksOf(EMPTY_NEW, ALL_SEEN, ["gifts"]), tab("inventory"))
		).toBe(true);
		expect(marked(marksOf(EMPTY_NEW, ALL_SEEN), "tab:pass", "pass")).toBe(
			false
		);
	});
});
