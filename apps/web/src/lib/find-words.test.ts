import { describe, expect, test } from "bun:test";

import { findsWords } from "./find-words";

const COAL_TOWN = ["Crash Course", "Coal Town", "mvm_coaltown"];

describe("the search over missions and items", () => {
	test("finds a map by each way players write it", () => {
		for (const typed of [
			"coal town",
			"Coaltown",
			"mvm_coaltown",
			"coal-town",
			" COAL ",
		]) {
			expect([typed, findsWords(typed, COAL_TOWN)]).toEqual([typed, true]);
		}
	});

	test("takes the words in any order", () => {
		expect(findsWords("coaltown crash", COAL_TOWN)).toBe(true);
		expect(findsWords("course town", COAL_TOWN)).toBe(true);
	});

	test("needs every word", () => {
		expect(findsWords("coal town decoy", COAL_TOWN)).toBe(false);
	});

	test("does not mind an apostrophe or an accent", () => {
		expect(findsWords("does drill", ["Doe's Drill"])).toBe(true);
		expect(findsWords("cafe", ["Café"])).toBe(true);
	});

	test("fits everything while nothing is typed", () => {
		expect(findsWords("", COAL_TOWN)).toBe(true);
		expect(findsWords("  ", COAL_TOWN)).toBe(true);
	});

	test("does not join the end of one name to the start of the next", () => {
		expect(findsWords("coursecoal", COAL_TOWN)).toBe(false);
	});
});
