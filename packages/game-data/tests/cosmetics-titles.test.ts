import { describe, expect, test } from "bun:test";

import {
	COSMETIC_CATALOG,
	COSMETIC_SLOTS,
	cosmeticEarnRule,
	SHOP_ITEMS,
	STRANGE_RANKS,
} from "../src/index";

// The Titles shelf of the Mann Co. Catalog (#282).

const titles = COSMETIC_CATALOG.filter((item) => item.kind === "title");
const sold = titles.filter((item) => item.source.kind === "bars");

/** What the plugin and TF2's world text can show. */
const PLAIN_TEXT = /^[\x20-\x7e]+$/;

describe("titles sold for bars", () => {
	test("there is a shelf of them, worn in the title slot", () => {
		expect(COSMETIC_SLOTS).toContain("title");
		expect(sold.length).toBeGreaterThanOrEqual(8);
	});

	test("each costs 9 or 18 bars, as a nameplate does, and only bars", () => {
		for (const item of sold) {
			const price = item.source.kind === "bars" ? item.source.bars : 0;
			expect([9, 18]).toContain(price);
			expect(cosmeticEarnRule(item)).toBeUndefined();
			expect(item.quality).toBe("unique");
		}
	});

	test("none is on the money shelf", () => {
		const money = JSON.stringify(SHOP_ITEMS);
		for (const item of sold) {
			expect(money).not.toContain(item.id);
		}
	});

	test("a name is short plain text that no other title has", () => {
		const names = titles.map((item) => item.name.toLowerCase());
		for (const item of sold) {
			expect(item.name).toMatch(PLAIN_TEXT);
			expect(item.name.length).toBeLessThanOrEqual(24);
			expect(
				names.filter((name) => name === item.name.toLowerCase())
			).toHaveLength(1);
		}
	});

	test("ids are unique in the whole catalog", () => {
		for (const item of sold) {
			expect(
				COSMETIC_CATALOG.filter((entry) => entry.id === item.id)
			).toHaveLength(1);
		}
	});

	test("Strange ranks are still never sold", () => {
		const ranks = titles.filter((item) => item.id.startsWith("title-strange-"));
		expect(ranks).toHaveLength(STRANGE_RANKS.length);
		for (const item of ranks) {
			expect(item.source.kind).not.toBe("bars");
		}
	});
});
