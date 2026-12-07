import { describe, expect, test } from "bun:test";

import { storeSections } from "../portal/store-nav";
import { shownTauntSlots } from "./taunt-bar-slots";
import {
	catalogHasTaunts,
	type TauntSource,
	tauntOffers,
} from "./taunt-offers";

// R-03: while the Catalog lists no taunt, the Store has no Taunts section,
// the lobby has no way to the taunt shop, and no taunt carries a "Soon" tag.
// They come back by themselves once the Catalog lists taunts.

const NONE = new Map<string, TauntSource>();
const ONE = new Map<string, TauntSource>([
	["taunt-schadenfreude", { kind: "metal", scrap: 18 }],
]);

describe("taunts follow the Catalog", () => {
	test("the shop shows only while the Catalog lists a taunt", () => {
		expect(catalogHasTaunts(NONE)).toBe(false);
		expect(catalogHasTaunts(ONE)).toBe(true);
	});

	test("the Store has a Taunts section only with Catalog taunts", () => {
		expect(storeSections({ shelf: false, taunts: false })).toEqual([
			"cosmetics",
			"spells",
		]);
		expect(storeSections({ shelf: false, taunts: true })).toEqual([
			"taunts",
			"cosmetics",
			"spells",
		]);
		expect(storeSections({ shelf: true, taunts: true })).toEqual([
			"taunts",
			"cosmetics",
			"spells",
			"mann-co",
		]);
	});

	test("with no Catalog taunts the shelf holds only the merc's own", () => {
		const offers = tauntOffers([], NONE);
		expect(offers.every((offer) => offer.state === "owned")).toBe(true);
		const states = tauntOffers([], ONE).map((offer) => offer.state);
		expect(states).toContain("sale");
		expect(states.every((state) => state === "owned" || state === "sale")).toBe(
			true
		);
	});
});

describe("the taunt bar without a shop", () => {
	const wave = { id: "class", name: "Class taunt" } as never;
	const slots = [wave, null, null, null, null, null, null, null];

	test("lists only filled slots, each keeping its number", () => {
		expect(shownTauntSlots(slots, false)).toEqual([{ slot: 0, taunt: wave }]);
		expect(shownTauntSlots([null, wave], false)).toEqual([
			{ slot: 1, taunt: wave },
		]);
	});

	test("with a shop, every slot shows so an empty one can be filled", () => {
		expect(shownTauntSlots(slots, true)).toHaveLength(8);
	});
});
