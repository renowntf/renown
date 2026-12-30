import { describe, expect, test } from "bun:test";

import { badgePicture, gradeBadge } from "./badge-picture";

describe("the badge's pictures", () => {
	test("a level is one cell of a strip of its skin", () => {
		expect(badgePicture(1)).toEqual({
			"--rb-strip": 'url("/assets/tf2/badges/0-0.webp")',
			"--rb-x": "0%",
		} as object);
		expect(badgePicture(25)).toMatchObject({
			"--rb-strip": 'url("/assets/tf2/badges/0-4.webp")',
			"--rb-x": "100%",
		});
		// The 12th level of skin 12: second on the third strip.
		expect(badgePicture(312)).toEqual({
			"--rb-strip": 'url("/assets/tf2/badges/12-2.webp")',
			"--rb-x": "25%",
		} as object);
		expect(badgePicture(5000)).toEqual(badgePicture(1200));
	});

	test("a grade shows its top level", () => {
		expect([1, 26, 51, 76].map(gradeBadge)).toEqual([
			"/assets/tf2/badges/level-25.webp",
			"/assets/tf2/badges/level-50.webp",
			"/assets/tf2/badges/level-75.webp",
			"/assets/tf2/badges/level-100.webp",
		]);
		expect(gradeBadge(100)).toBe("/assets/tf2/badges/level-100.webp");
	});
});
