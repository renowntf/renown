import { describe, expect, test } from "bun:test";

import type { TfWornItem } from "@renown/game-data";
import { itemFacts } from "./loadout-item-facts";
import type { PaintKits } from "./use-paint-kits";

const KITS: PaintKits = {
	legacy: { "15003": 12 },
	names: { "12": "Backwoods Boomstick", "300": "Night Owl" },
};

function worn(item: Partial<TfWornItem>): TfWornItem {
	return { defindex: 199, position: "secondary", quality: 6, ...item };
}

const lines = (facts: ReturnType<typeof itemFacts>) =>
	facts.map((fact) => (fact.label ? `${fact.label}: ${fact.text}` : fact.text));

describe("itemFacts", () => {
	test("a plain unique weapon has nothing to say", () => {
		expect(itemFacts(worn({}))).toEqual([]);
		expect(itemFacts(undefined)).toEqual([]);
	});

	test("an older decorated weapon names its war paint and wear", () => {
		const facts = itemFacts(worn({ defindex: 15_003, quality: 15, wear: 1 }), {
			paintKits: KITS,
		});
		expect(lines(facts)).toEqual([
			"Decorated Weapon",
			"War paint: Backwoods Boomstick",
			"Wear: Factory New",
		]);
		// The name says the war paint and wear, not the quality.
		expect(facts.map((fact) => fact.inName)).toEqual([false, true, true]);
	});

	test("a newer decorated weapon reads its own war paint number", () => {
		const facts = itemFacts(
			worn({ defindex: 201, quality: 15, warPaint: 300, wear: 3 }),
			{ paintKits: KITS }
		);
		expect(lines(facts)).toContain("War paint: Night Owl");
		expect(lines(facts)).toContain("Wear: Field-Tested");
	});

	test("the war paint waits for paintkits.json", () => {
		const facts = itemFacts(worn({ defindex: 15_003, quality: 15, wear: 2 }));
		expect(lines(facts)).toEqual(["Decorated Weapon", "Wear: Minimal Wear"]);
	});

	test("a strange professional killstreak weapon, in TF2's order", () => {
		const facts = itemFacts(worn({ killstreak: 3, quality: 11, sheen: 7 }));
		expect(lines(facts)).toEqual([
			"Strange",
			"Killstreaks active",
			"Sheen: Hot Rod",
		]);
		expect(facts.map((fact) => fact.inName)).toEqual([true, true, false]);
		expect(facts[0]?.tone).toBe("quality");
	});

	test("an unknown sheen id says nothing", () => {
		expect(lines(itemFacts(worn({ killstreak: 2, sheen: 99 })))).toEqual([
			"Killstreaks active",
		]);
	});

	test("a custom name leads with the real item, and the name says nothing", () => {
		const facts = itemFacts(
			worn({ customName: "Boomer", killstreak: 1, quality: 11 }),
			{ baseTitle: "Strange Killstreak Shotgun" }
		);
		expect(lines(facts)).toEqual([
			"Strange Killstreak Shotgun",
			"Strange",
			"Killstreaks active",
		]);
		expect(facts.every((fact) => !fact.inName)).toBe(true);
	});

	test("a hat's unusual effect and paint", () => {
		const facts = itemFacts(worn({ position: "head", quality: 5 }), {
			effect: "Burning Flames",
			paintName: "Team Spirit",
		});
		expect(lines(facts)).toEqual([
			"Unusual",
			"Unusual effect: Burning Flames",
			"Paint: Team Spirit",
		]);
		expect(facts[1]?.tone).toBe("unusual");
	});
});
