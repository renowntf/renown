import { describe, expect, test } from "bun:test";

import { phaseLabelRoom } from "./boss-bar";

describe("phaseLabelRoom", () => {
	test("evenly spaced marks each get the gap to the next one", () => {
		const marks = [0.75, 0.5, 0.25];
		expect(marks.map((_, i) => phaseLabelRoom(marks, i))).toEqual([25, 25, 25]);
	});

	test("uneven marks take the nearer neighbour or twice the way to the end", () => {
		const marks = [0.6, 0.3];
		expect(phaseLabelRoom(marks, 0)).toBeCloseTo(30);
		expect(phaseLabelRoom(marks, 1)).toBeCloseTo(30);
		expect(phaseLabelRoom([0.9, 0.5], 0)).toBeCloseTo(20);
	});

	test("a single mark gets twice the way to the nearer end", () => {
		expect(phaseLabelRoom([0.5], 0)).toBe(100);
		expect(phaseLabelRoom([0.2], 0)).toBeCloseTo(40);
	});
});
