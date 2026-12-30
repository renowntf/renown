import { describe, expect, test } from "bun:test";
import type { TfClassLoadout } from "@renown/game-data";

import type { ClassCatalog } from "@/lib/tf-stage-renown/catalog";

import { mercLoadout } from "./merc-hat";

/** A Heavy's catalog, cut to what these tests wear. */
const catalog: ClassCatalog = {
	class: "heavy",
	items: {
		"15": { n: "Minigun", s: "primary" },
		"30": { b: { hat: 1 }, n: "Hat in a misc slot", s: "cosmetic" },
		"96": { b: { hat: 1 }, n: "Officer's Ushanka", s: "cosmetic" },
		"200": { n: "Boots", s: "cosmetic" },
	},
	stock: {},
	v: 1,
};

const own: TfClassLoadout = [
	{ defindex: 15, position: "primary", quality: 6 },
	{ defindex: 40, effect: 13, position: "head", quality: 5 },
	{ defindex: 30, position: "misc", quality: 6 },
	{ defindex: 200, position: "misc2", quality: 6 },
];

const ushanka = { classId: "heavy", hat: "hat-officers-ushanka" } as const;

describe("what the merc of a profile picture wears", () => {
	test("the Catalog hat replaces the TF2 hats, in its paint", () => {
		const worn = mercLoadout(
			own,
			{ ...ushanka, paint: "paint-team-spirit" },
			catalog,
			false
		);
		expect(worn).toEqual([
			{ defindex: 15, position: "primary", quality: 6 },
			{
				defindex: 96,
				paint: 0xb8_38_3b,
				paintBlu: 0x58_85_a2,
				position: "head",
				quality: 6,
			},
			{ defindex: 200, position: "misc2", quality: 6 },
		]);
	});

	test("without a Catalog hat he wears his TF2 loadout", () => {
		expect(mercLoadout(own, { classId: "heavy" }, catalog, false)).toEqual(own);
	});

	test("a hat of another class, or with no model here, stays off", () => {
		expect(
			mercLoadout(
				own,
				{ classId: "heavy", hat: "hat-bonk-helm" },
				catalog,
				false
			)
		).toEqual(own);
		expect(
			mercLoadout(
				own,
				{ classId: "heavy", hat: "hat-team-captain" },
				catalog,
				false
			)
		).toEqual(own);
		expect(mercLoadout(own, ushanka, null, false)).toEqual(own);
	});

	test("one Unusual effect at a time: the card's own wins", () => {
		const worn = mercLoadout(own, { classId: "heavy" }, catalog, true);
		expect(worn.some((item) => "effect" in item)).toBe(false);
		expect(worn).toHaveLength(own.length);
	});

	test("the shared TF2 loadout is left as it was", () => {
		const before = structuredClone(own);
		mercLoadout(own, ushanka, catalog, true);
		expect(own).toEqual(before);
	});
});
