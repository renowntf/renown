import { describe, expect, test } from "bun:test";

import { centreOut, middleSpot, standInRanks } from "./lineup-order";

describe("centreOut", () => {
	test("you stand in the middle, the party on both sides", () => {
		expect(centreOut(["you", "a", "b"], 0)).toEqual(["b", "you", "a"]);
		expect(centreOut(["a", "you", "b", "c", "d"], 1)).toEqual([
			"d",
			"b",
			"you",
			"a",
			"c",
		]);
	});

	test("an even row puts the extra place on the right", () => {
		expect(centreOut(["you", "a", "b", "c"], 0)).toEqual([
			"b",
			"you",
			"a",
			"c",
		]);
		expect(middleSpot(6)).toBe(2);
	});

	test("nobody is lost or doubled, whatever the size", () => {
		for (let size = 1; size <= 10; size += 1) {
			const row = Array.from({ length: size }, (_, index) => index);
			for (let centre = 0; centre < size; centre += 1) {
				const placed = centreOut(row, centre);
				expect(placed[middleSpot(size)]).toBe(centre);
				expect([...placed].sort((a, b) => a - b)).toEqual(row);
			}
		}
	});

	test("without a centre the order stays", () => {
		expect(centreOut(["a", "b"], -1)).toEqual(["a", "b"]);
	});
});

describe("standInRanks", () => {
	test("you take the middle of the front rank, the rest fill from the front", () => {
		const squad = ["a", "you", "b", "c", "d", "e", "f"];
		expect(standInRanks(squad, 1, [5, 2])).toEqual([
			// front rank, left to right
			"d",
			"b",
			"you",
			"a",
			"c",
			// the rank behind
			"e",
			"f",
		]);
	});

	test("one rank is the plain centre-out row", () => {
		expect(standInRanks(["you", "a", "b"], 0, [3])).toEqual(["b", "you", "a"]);
	});

	test("nobody is lost when the ranks hold everyone", () => {
		const squad = Array.from({ length: 10 }, (_, index) => index);
		const stood = standInRanks(squad, 4, [5, 4, 1]);
		expect([...stood].sort((a, b) => a - b)).toEqual(squad);
		expect(stood[2]).toBe(4);
	});
});
