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

	test("a Strange weapon's rank and Strange parts, in TF2's words", () => {
		const facts = itemFacts(
			worn({
				defindex: 205,
				killstreak: 3,
				position: "primary",
				quality: 11,
				sheen: 7,
				strange: [
					{ count: 8500, type: 0 },
					{ count: 56, type: 39 },
					{ count: 1234, type: 28 },
				],
			}),
			{ itemName: "Rocket Launcher" }
		);
		expect(lines(facts)).toEqual([
			"Strange",
			"Hale's Own Rocket Launcher - Kills: 8,500",
			"Robots Destroyed: 56",
			"Dominations: 1,234",
			"Killstreaks active",
			"Sheen: Hot Rod",
		]);
		expect(facts.map((fact) => fact.tone)).toEqual([
			"quality",
			"strange",
			"strange",
			"strange",
			undefined,
			undefined,
		]);
		// A phone tile shows the rank and the parts under the name too.
		expect(facts.slice(1, 4).every((fact) => !fact.inName)).toBe(true);
	});

	test("the rank line names TF2's item type, not the item", () => {
		// The Direct Hit is a "Rocket Launcher" on its card, and a new count
		// wears the first rank.
		const facts = itemFacts(
			worn({ defindex: 127, quality: 11, strange: [{ count: 0, type: 0 }] }),
			{ itemName: "The Direct Hit" }
		);
		expect(lines(facts)).toEqual([
			"Strange",
			"Strange Rocket Launcher - Kills: 0",
		]);
	});

	test("a score type with its own ladder climbs it", () => {
		const facts = itemFacts(
			worn({ quality: 11, strange: [{ count: 300, type: 39 }] }),
			{ itemName: "Shotgun" }
		);
		expect(lines(facts)[1]).toBe(
			"Scarcely Lethal Shotgun - Robots Destroyed: 300"
		);
	});

	test("an unknown score type says nothing, and no counters say nothing", () => {
		const facts = itemFacts(
			worn({
				quality: 11,
				strange: [
					{ count: 10, type: 999 },
					{ count: 4, type: 998 },
				],
			}),
			{ itemName: "Shotgun" }
		);
		expect(lines(facts)).toEqual(["Strange"]);
		expect(lines(itemFacts(worn({ quality: 11 })))).toEqual(["Strange"]);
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
