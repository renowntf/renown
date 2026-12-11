import { describe, expect, test } from "bun:test";

import { frameOf, TIERS, tierOf } from "./contracker-tier";

// The ConTracker's plating on real counts: the game's 2500 / 5000 / 6840
// contract points (items_game.txt, item 5869) at 100 points a contract.

describe("ConTracker plating", () => {
	test("the ladder is the game's four platings at 0, 25, 50 and 68", () => {
		expect(TIERS.map((tier) => [tier.id, tier.at])).toEqual([
			["gravel", 0],
			["bronze", 25],
			["silver", 50],
			["australium", 68],
		]);
	});

	test("a new merc is Gravel with a real 0, 25 to Bronze", () => {
		const standing = tierOf(0);
		expect(standing.tier.id).toBe("gravel");
		expect(standing.finished).toBe(0);
		expect(standing.share).toBe(0);
		expect(standing.next?.id).toBe("bronze");
	});

	test("each step is reached on its count, not one before", () => {
		expect(tierOf(24).tier.id).toBe("gravel");
		expect(tierOf(25).tier.id).toBe("bronze");
		expect(tierOf(49).tier.id).toBe("bronze");
		expect(tierOf(50).tier.id).toBe("silver");
		expect(tierOf(67).tier.id).toBe("silver");
		expect(tierOf(68).tier.id).toBe("australium");
	});

	test("the bar fills from this plating to the next", () => {
		expect(tierOf(10).share).toBeCloseTo(40);
		expect(tierOf(37).share).toBeCloseTo(48);
		expect(tierOf(59).share).toBeCloseTo(50);
	});

	test("Australium is the last: full bar, nothing next, however many more", () => {
		for (const count of [68, 69, 500]) {
			const standing = tierOf(count);
			expect(standing.tier.id).toBe("australium");
			expect(standing.next).toBeNull();
			expect(standing.share).toBe(100);
		}
	});

	test("a broken count reads as 0, never as progress", () => {
		for (const count of [-3, Number.NaN, Number.POSITIVE_INFINITY]) {
			expect(tierOf(count).finished).toBe(0);
			expect(tierOf(count).tier.id).toBe("gravel");
		}
		expect(tierOf(30.9).finished).toBe(30);
	});

	test("each plating has its own frame", () => {
		expect(new Set(TIERS.map(frameOf)).size).toBe(TIERS.length);
	});
});
