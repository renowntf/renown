import { describe, expect, test } from "bun:test";

import { bookThing } from "../portal/new-things";
import {
	EMPTY_NEW,
	newAmong,
	parseNewState,
	publishScope,
	scopesHoldNew,
	seeThings,
} from "./new-marks-state";

function sets(state: ReturnType<typeof publishScope>) {
	const known: Record<string, ReadonlySet<string>> = {};
	for (const [scope, list] of Object.entries(state.known)) {
		known[scope] = new Set(list);
	}
	return { fresh: new Set(state.fresh), known };
}

describe("new things", () => {
	test("the first answer of a scope is the baseline: nothing is new", () => {
		const state = publishScope(EMPTY_NEW, "backpack", ["badge-a", "spell-b"]);
		expect(state.fresh).toEqual([]);
		expect(state.known.backpack).toEqual(["badge-a", "spell-b"]);
	});

	test("a thing that came after the baseline is new", () => {
		let state = publishScope(EMPTY_NEW, "backpack", ["badge-a"]);
		state = publishScope(state, "backpack", ["badge-a", "token-x"]);
		expect(state.fresh).toEqual(["token-x"]);
	});

	test("the same answer again changes nothing, in any order", () => {
		const state = publishScope(EMPTY_NEW, "backpack", ["b", "a"]);
		expect(publishScope(state, "backpack", ["a", "b", "a"])).toBe(state);
	});

	test("a thing another scope already knew is not new", () => {
		let state = publishScope(EMPTY_NEW, "backpack", ["token-x"]);
		state = publishScope(state, "book:tokens", []);
		state = publishScope(state, "book:tokens", ["token-x"]);
		expect(state.fresh).toEqual([]);
	});

	test("one new thing in two scopes is one mark, seen once for both", () => {
		let state = publishScope(EMPTY_NEW, "backpack", []);
		state = publishScope(state, "book:tokens", ["token-y"]);
		state = publishScope(state, "backpack", ["token-y"]);
		expect(state.fresh).toEqual([]);
		state = publishScope(state, "backpack", ["token-y", "token-z"]);
		state = publishScope(state, "book:tokens", ["token-y", "token-z"]);
		expect(state.fresh).toEqual(["token-z"]);
		const { fresh, known } = sets(state);
		expect(scopesHoldNew(fresh, known, ["backpack"])).toBe(true);
		expect(scopesHoldNew(fresh, known, ["book:tokens"])).toBe(true);
		state = seeThings(state, ["token-z"]);
		expect(state.fresh).toEqual([]);
	});

	test("a new thing that leaves its scope stops being new", () => {
		let state = publishScope(EMPTY_NEW, "orders", ["order-1"]);
		state = publishScope(state, "orders", ["order-1", "order-2"]);
		expect(state.fresh).toEqual(["order-2"]);
		state = publishScope(state, "orders", ["order-1"]);
		expect(state.fresh).toEqual([]);
	});

	test("an empty answer after a full one is ignored", () => {
		let state = publishScope(EMPTY_NEW, "store", ["store-a"]);
		state = publishScope(state, "store", ["store-a", "store-b"]);
		expect(publishScope(state, "store", [])).toBe(state);
		state = publishScope(state, "store", ["store-a", "store-b"]);
		expect(state.fresh).toEqual(["store-b"]);
	});

	test("an empty scope can fill and its first things are new", () => {
		let state = publishScope(EMPTY_NEW, "heads", []);
		state = publishScope(state, "heads", ["head-1"]);
		expect(state.fresh).toEqual(["head-1"]);
	});

	test("looking at a thing takes its mark; others stay", () => {
		let state = publishScope(EMPTY_NEW, "store", []);
		state = publishScope(state, "store", ["store-a", "store-b"]);
		state = seeThings(state, ["store-a"]);
		expect(state.fresh).toEqual(["store-b"]);
		expect(seeThings(state, ["store-a"])).toBe(state);
	});

	test("a parent holds new until its last child is seen", () => {
		let state = publishScope(EMPTY_NEW, "cosmetics", []);
		state = publishScope(state, "orders", []);
		state = publishScope(state, "cosmetics", ["cosmetic-1", "cosmetic-2"]);
		const scopes = ["cosmetics"];
		expect(scopesHoldNew(sets(state).fresh, sets(state).known, scopes)).toBe(
			true
		);
		state = seeThings(state, ["cosmetic-1"]);
		expect(scopesHoldNew(sets(state).fresh, sets(state).known, scopes)).toBe(
			true
		);
		expect(
			scopesHoldNew(sets(state).fresh, sets(state).known, ["orders"])
		).toBe(false);
		state = seeThings(state, ["cosmetic-2"]);
		expect(scopesHoldNew(sets(state).fresh, sets(state).known, scopes)).toBe(
			false
		);
	});

	test("newAmong lists the new ones in order", () => {
		expect(newAmong(new Set(["b", "d"]), ["a", "b", "c", "d"])).toEqual([
			"b",
			"d",
		]);
		expect(newAmong(new Set(), ["a"])).toEqual([]);
	});

	test("a saved state reads back, and junk reads as empty", () => {
		let state = publishScope(EMPTY_NEW, "orders", ["order-1"]);
		state = publishScope(state, "orders", ["order-1", "order-2"]);
		expect(parseNewState(JSON.stringify(state))).toEqual(state);
		expect(parseNewState(null)).toEqual(EMPTY_NEW);
		expect(parseNewState("{not json")).toEqual(EMPTY_NEW);
		expect(parseNewState("42")).toEqual(EMPTY_NEW);
		expect(
			parseNewState(JSON.stringify({ fresh: ["a", 3], known: { x: [1, "b"] } }))
		).toEqual({ fresh: ["a"], known: { x: ["b"] } });
	});

	test("a weapon spell is one thing in the backpack and the Book", () => {
		expect(bookThing("imprint-flame")).toBe("weapon-spell-flame");
		expect(bookThing("token-class:t1:scout")).toBe("token-class:t1:scout");
	});
});
