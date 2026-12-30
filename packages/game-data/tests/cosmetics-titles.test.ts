import { describe, expect, test } from "bun:test";

import {
	COSMETIC_CATALOG,
	COSMETIC_SLOTS,
	CUSTOM_TITLE_ID,
	CUSTOM_TITLE_PLACEHOLDER,
	cleanCosmeticLoadout,
	cleanCustomTitle,
	cosmeticEarnRule,
	cosmeticItem,
	customTitleProblem,
	SHOP_ITEMS,
	STRANGE_RANKS,
	wornTitleName,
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
			// The custom title is the dearest one.
			expect(item.id === CUSTOM_TITLE_ID ? [27] : [9, 18]).toContain(price);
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

describe("the title a merc writes", () => {
	test("it is one title of the shelf, in the title slot", () => {
		expect(cosmeticItem(CUSTOM_TITLE_ID)?.kind).toBe("title");
		expect(cleanCosmeticLoadout({ title: CUSTOM_TITLE_ID })).toEqual({
			title: CUSTOM_TITLE_ID,
		});
	});

	test("words are kept with one space between them", () => {
		expect(cleanCustomTitle("  Robot \n  Repairman ")).toBe("Robot Repairman");
	});

	test("plain short words are fine", () => {
		for (const words of [
			CUSTOM_TITLE_PLACEHOLDER,
			"Robot Repairman",
			"Pootis!",
			"No. 1 Dispenser",
			"Bonk & Run",
			"ok",
		]) {
			expect(`${words}: ${customTitleProblem(words)}`).toBe(`${words}: null`);
		}
	});

	test("anything else says what is wrong", () => {
		for (const [words, why] of [
			["", "at least 2"],
			["x", "at least 2"],
			["A title with too many letters", "24"],
			["Tänk", "plain letters"],
			["<b>Tank</b>", "plain letters"],
			["100%", "plain letters"],
			["1234", "one letter"],
			["renown.tf", "links"],
		] as const) {
			expect(customTitleProblem(words)).toContain(why);
		}
	});

	test("a look shows the words, and any other title its name", () => {
		expect(
			wornTitleName({ title: CUSTOM_TITLE_ID, titleText: "Robot Repairman" })
		).toBe("Robot Repairman");
		expect(wornTitleName({ title: CUSTOM_TITLE_ID })).toBeNull();
		const [first] = sold;
		expect(wornTitleName({ title: first?.id })).toBe(first?.name ?? "");
		expect(wornTitleName({})).toBeNull();
		expect(wornTitleName(undefined)).toBeNull();
	});
});
