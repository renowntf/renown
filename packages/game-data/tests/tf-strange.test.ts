// Strange items in the Steam backpack: the kill eater counts and score types
// (tf-strange.ts) reach the loadout, the item's own counter first, so the
// Loadout can show its rank and Strange parts as TF2 does.

import { describe, expect, test } from "bun:test";

import { loadoutFromBackpack, type SteamBackpackItem } from "../src/tf-loadout";
import {
	bitsAsFloat,
	cleanStrangeCounters,
	floatAsBits,
	strangeFromBackpack,
	TF_STRANGE_COUNTERS,
	tfStrangeCount,
} from "../src/tf-strange";
import {
	tfItemTypeName,
	tfStrangeRank,
	tfStrangeTypeName,
} from "../src/tf-strange-names";

type Attribute = NonNullable<SteamBackpackItem["attributes"]>[number];

/** A count as Steam sends it: the number, and its bits read as a float. */
function count(defindex: number, value: number): Attribute {
	return { defindex, float_value: bitsAsFloat(value), value };
}

/** A score type as Steam sends it: the float, and its bits as a number. */
function scoreType(defindex: number, type: number): Attribute {
	return { defindex, float_value: type, value: floatAsBits(type) };
}

/** A Soldier's Strange primary with these attributes, as it lands. */
function worn(attributes: Attribute[]) {
	const loadout = loadoutFromBackpack({
		result: {
			items: [
				{
					attributes,
					defindex: 205,
					equipped: [{ class: 3, slot: 0 }],
					quality: 11,
				},
			],
			status: 1,
		},
	});
	return loadout.classes.soldier?.[0];
}

describe("Strange counters from the Steam backpack", () => {
	test("the item's own counter and its Strange parts, in TF2's order", () => {
		const item = worn([
			scoreType(380, 39),
			count(379, 56),
			count(214, 8500),
			scoreType(292, 0),
			count(381, 1234),
			scoreType(382, 28),
		]);
		expect(item?.strange).toEqual([
			{ count: 8500, type: 0 },
			{ count: 56, type: 39 },
			{ count: 1234, type: 28 },
		]);
	});

	test("an own counter with no score type counts kills", () => {
		expect(worn([count(214, 12)])?.strange).toEqual([{ count: 12, type: 0 }]);
	});

	test("a count of 0 is a counter, not a missing one", () => {
		expect(worn([count(214, 0)])?.strange).toEqual([{ count: 0, type: 0 }]);
	});

	test("a second and third counter of the item's own", () => {
		const item = worn([
			count(214, 40),
			scoreType(292, 64),
			count(294, 7),
			scoreType(293, 1),
			count(494, 3),
			scoreType(495, 2),
		]);
		expect(item?.strange).toEqual([
			{ count: 40, type: 64 },
			{ count: 7, type: 1 },
			{ count: 3, type: 2 },
		]);
	});

	test("a count sent only as its float bits still reads", () => {
		const item = worn([
			{ defindex: 214, float_value: bitsAsFloat(4321) },
			{ defindex: 292, value: String(floatAsBits(6)) },
		]);
		expect(item?.strange).toEqual([{ count: 4321, type: 6 }]);
	});

	test("an item with no own counter has no Strange data", () => {
		expect(worn([])?.strange).toBeUndefined();
		expect(worn([count(379, 56), scoreType(380, 39)])?.strange).toBeUndefined();
		expect(strangeFromBackpack({ defindex: 205, quality: 6 })).toBeUndefined();
	});

	test("a Strange part with no score type is left out", () => {
		expect(worn([count(214, 5), count(379, 9)])?.strange).toEqual([
			{ count: 5, type: 0 },
		]);
	});

	test("a malformed count or score type is left out", () => {
		expect(
			worn([{ defindex: 214, value: -1 }, scoreType(292, 0)])?.strange
		).toBeUndefined();
		expect(
			worn([count(214, 5), count(379, 9), scoreType(380, 1.5)])?.strange
		).toEqual([{ count: 5, type: 0 }]);
	});
});

describe("Stored Strange counters", () => {
	test("keeps whole numbers in range, at most one per kill eater pair", () => {
		expect(
			cleanStrangeCounters([
				{ count: 5, type: 0 },
				{ count: -1, type: 39 },
				{ count: 2, type: 1001 },
				{ count: "3", type: 1 },
				null,
				{ count: 7, type: 28 },
			])
		).toEqual([
			{ count: 5, type: 0 },
			{ count: 7, type: 28 },
		]);
		const many = Array.from({ length: 9 }, (_, at) => ({
			count: at,
			type: 0,
		}));
		expect(cleanStrangeCounters(many)).toHaveLength(TF_STRANGE_COUNTERS);
		expect(cleanStrangeCounters([])).toBeUndefined();
		expect(cleanStrangeCounters("strange")).toBeUndefined();
	});
});

describe("TF2's Strange words", () => {
	test("ranks climb the kills ladder at TF2's counts", () => {
		expect(tfStrangeRank({ count: 0, type: 0 })).toBe("Strange");
		expect(tfStrangeRank({ count: 9, type: 0 })).toBe("Strange");
		expect(tfStrangeRank({ count: 10, type: 0 })).toBe("Unremarkable");
		expect(tfStrangeRank({ count: 8499, type: 0 })).toBe("Australian");
		expect(tfStrangeRank({ count: 8500, type: 0 })).toBe("Hale's Own");
	});

	test("a score type with its own ladder climbs that one", () => {
		expect(tfStrangeRank({ count: 100, type: 39 })).toBe("Unremarkable");
		expect(tfStrangeRank({ count: 250, type: 39 })).toBe("Scarcely Lethal");
	});

	test("score types and item types by TF2's names", () => {
		expect(tfStrangeTypeName(0)).toBe("Kills");
		expect(tfStrangeTypeName(39)).toBe("Robots Destroyed");
		expect(tfStrangeTypeName(999)).toBeUndefined();
		expect(tfItemTypeName(127)).toBe("Rocket Launcher");
		expect(tfItemTypeName(205)).toBe("Rocket Launcher");
		expect(tfItemTypeName(54)).toBe("Cosmetic Item");
		expect(tfItemTypeName(65_535)).toBeUndefined();
	});

	test("counts read with thousands commas, as the site writes counts", () => {
		expect(tfStrangeCount(8500)).toBe("8,500");
		expect(tfStrangeCount(56)).toBe("56");
	});
});
