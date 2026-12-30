import { describe, expect, test } from "bun:test";

import {
	itemsTabOf,
	standingTabs,
	storeHashOf,
	storePlaceOfHash,
} from "./store-place";

describe("the Mann Co. Store's address", () => {
	test("the bare address and an unknown hash open the front page", () => {
		expect(storePlaceOfHash("")).toEqual({ tab: "home", type: null });
		expect(storePlaceOfHash("#nothing")).toEqual({ tab: "home", type: null });
	});

	test("an item type opens its own tab at that type", () => {
		expect(storePlaceOfHash("#hat")).toEqual({ tab: "cosmetics", type: "hat" });
		expect(storePlaceOfHash("#sheen")).toEqual({
			tab: "weapons",
			type: "sheen",
		});
		expect(storePlaceOfHash("#frame")).toEqual({ tab: "card", type: "frame" });
		expect(storePlaceOfHash("#lobby")).toEqual({
			tab: "backgrounds",
			type: "lobby",
		});
		expect(storePlaceOfHash("#loading")).toEqual({
			tab: "backgrounds",
			type: "loading",
		});
	});

	test("old addresses still land", () => {
		expect(storePlaceOfHash("#items")).toEqual({
			tab: "cosmetics",
			type: null,
		});
		expect(storePlaceOfHash("#cosmetics")).toEqual({
			tab: "cosmetics",
			type: null,
		});
		expect(storePlaceOfHash("#cosmetics-paint")).toEqual({
			tab: "cosmetics",
			type: "paint",
		});
	});

	test("a place writes the hash that opens it again", () => {
		for (const hash of [
			"",
			"#cosmetics",
			"#hat",
			"#taunts",
			"#weapons",
			"#australium",
			"#spells",
			"#card",
			"#banner",
			"#backgrounds",
			"#lobby",
			"#loading",
			"#mann-co",
		]) {
			expect(storeHashOf(storePlaceOfHash(hash))).toBe(hash);
		}
	});

	test("every kind sold has a tab", () => {
		expect(itemsTabOf("noisemaker")).toBe("cosmetics");
		expect(itemsTabOf("australium")).toBe("weapons");
		expect(itemsTabOf("profileEffect")).toBe("card");
		expect(itemsTabOf("loading")).toBe("backgrounds");
	});
});

describe("the Mann Co. Store's tabs", () => {
	test("only Home stands while nothing is for sale", () => {
		expect(
			standingTabs({ items: [], money: false, spells: false, taunts: false })
		).toEqual(["home"]);
	});

	test("tabs stand in the Loadout's order of shelves", () => {
		expect(
			standingTabs({
				items: ["backgrounds", "card", "weapons", "cosmetics"],
				money: true,
				spells: true,
				taunts: true,
			})
		).toEqual([
			"home",
			"cosmetics",
			"taunts",
			"weapons",
			"spells",
			"card",
			"backgrounds",
			"mann-co",
		]);
	});
});
