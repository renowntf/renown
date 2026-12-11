// Decorated weapons in the Steam backpack: the war paint (attribute 834, a
// whole number) and the wear (attribute 725, the texture wear 0.2 to 1.0)
// reach the loadout, so the Loadout can name the weapon as TF2 does.

import { describe, expect, test } from "bun:test";

import {
	loadoutFromBackpack,
	type SteamBackpackItem,
	TF_QUALITY_DECORATED,
	TF_WEARS,
	tfWearStep,
} from "../src/tf-loadout";

type Attribute = NonNullable<SteamBackpackItem["attributes"]>[number];

/** A whole number as the float Steam sends beside it (the same bits). */
function bitsAsFloat(bits: number): number {
	return new Float32Array(new Uint32Array([bits]).buffer)[0] as number;
}

/** A Soldier's primary with these attributes, as it lands in the loadout. */
function worn(attributes: Attribute[], defindex = 205) {
	const loadout = loadoutFromBackpack({
		result: {
			items: [
				{
					attributes,
					defindex,
					equipped: [{ class: 3, slot: 0 }],
					quality: TF_QUALITY_DECORATED,
				},
			],
			status: 1,
		},
	});
	return loadout.classes.soldier?.[0];
}

describe("Decorated weapons from the Steam backpack", () => {
	test("the war paint is the whole number Steam stores", () => {
		const item = worn([
			{ defindex: 834, float_value: bitsAsFloat(303), value: 303 },
			{ defindex: 725, float_value: 0.600_000_023_841_857_9, value: 1 },
		]);
		expect(item).toMatchObject({
			defindex: 205,
			position: "primary",
			quality: 15,
			warPaint: 303,
			wear: 3,
		});
	});

	test("war paint 0 (Red Rock Roscoe) is a war paint, not a missing one", () => {
		expect(worn([{ defindex: 834, float_value: 0, value: 0 }])?.warPaint).toBe(
			0
		);
	});

	test("a number sent as a string, or only as the float, still reads", () => {
		expect(worn([{ defindex: 834, value: "102" }])?.warPaint).toBe(102);
		expect(
			worn([{ defindex: 834, float_value: bitsAsFloat(410) }])?.warPaint
		).toBe(410);
	});

	test("a value that holds a float's bits is turned back", () => {
		const bits = new Uint32Array(new Float32Array([66]).buffer)[0] as number;
		expect(worn([{ defindex: 834, value: bits }])?.warPaint).toBe(66);
	});

	test("nothing that is not a paint kit number becomes a war paint", () => {
		for (const value of [-1, 2.5, 70_000_000_000, "abc", ""]) {
			expect(worn([{ defindex: 834, value }])?.warPaint).toBeUndefined();
		}
		expect(worn([])?.warPaint).toBeUndefined();
		expect(worn([{ defindex: 142, float_value: 303 }])?.warPaint).toBe(
			undefined
		);
	});

	test("each wear Steam sends is one of TF2's five", () => {
		const names = [0.2, 0.4, 0.6, 0.8, 1].map(
			(wear) => TF_WEARS[tfWearStep(wear) ?? 0]
		);
		expect(names).toEqual([
			"Factory New",
			"Minimal Wear",
			"Field-Tested",
			"Well-Worn",
			"Battle Scarred",
		]);
		// As a 32-bit float, 0.2 is 0.20000000298...
		expect(tfWearStep(Math.fround(0.2))).toBe(1);
		expect(tfWearStep(Math.fround(0.8))).toBe(4);
	});

	test("a wear TF2 does not have is no wear", () => {
		for (const wear of [undefined, 0, 0.1, 0.3, 0.5, 1.2, -0.2, Number.NaN]) {
			expect(tfWearStep(wear)).toBeUndefined();
		}
		expect(worn([{ defindex: 725, float_value: 0.5 }])?.wear).toBeUndefined();
	});

	test("an older decorated weapon keeps its wear without a war paint number", () => {
		// Item 15000 is the Night Owl Sniper Rifle itself: no attribute 834.
		const item = worn([{ defindex: 725, float_value: 0.4 }], 15_000);
		expect(item?.wear).toBe(2);
		expect(item?.warPaint).toBeUndefined();
	});
});
