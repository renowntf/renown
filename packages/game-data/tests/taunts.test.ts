import { describe, expect, test } from "bun:test";

import {
	COSMETIC_CATALOG,
	cleanTauntBarChoice,
	hasTaunt,
	isPartnerTaunt,
	isTouchTaunt,
	parsePartyTaunt,
	tauntItemsOf,
} from "../src/index";

// The Catalog's taunts, and who has one (cosmetics/taunts.ts,
// party-taunt.ts). Example data only.

const TAUNTS = COSMETIC_CATALOG.filter((item) => item.kind === "taunt");
const BARS = [27, 36, 45];

describe("the Catalog's taunts", () => {
	test("are sold for Australium bars only", () => {
		expect(TAUNTS).toHaveLength(37);
		expect(new Set(TAUNTS.map((item) => item.id)).size).toBe(TAUNTS.length);
		for (const { source } of TAUNTS) {
			expect(source.kind).toBe("bars");
			expect(BARS).toContain(source.kind === "bars" ? source.bars : 0);
		}
	});

	test("are found by TF2's own item number, each once", () => {
		expect(tauntItemsOf([1118, 463, 1118, 205])).toEqual([
			"taunt-conga",
			"taunt-schadenfreude",
		]);
		expect(tauntItemsOf([])).toEqual([]);
	});

	test("belong to who has the item, or the pose it was first sold as", () => {
		expect(hasTaunt("weapon", new Set())).toBe(true);
		expect(hasTaunt("conga", new Set())).toBe(false);
		expect(hasTaunt("conga", new Set(["taunt-conga"]))).toBe(true);
		expect(hasTaunt("schadenfreude", new Set(["pose-schadenfreude"]))).toBe(
			true
		);
		expect(hasTaunt("made-up", new Set(["taunt-made-up"]))).toBe(false);
	});

	test("know which ones two mercs do together", () => {
		expect(isPartnerTaunt("conga")).toBe(true);
		expect(isPartnerTaunt("schadenfreude")).toBe(false);
	});

	test("know in which ones the two touch", () => {
		const touch = TAUNTS.map((item) => item.id.replace("taunt-", ""))
			.filter(isTouchTaunt)
			.sort();
		expect(touch).toEqual([
			"bear-hug",
			"fist-bump",
			"flippin-awesome",
			"high-five",
			"neck-snap",
			"rock-paper-scissors",
			"skullcracker",
		]);
		expect(touch.every(isPartnerTaunt)).toBe(true);
	});
});

describe("a taunt bar", () => {
	test("keeps taunts only, in eight slots", () => {
		expect(
			cleanTauntBarChoice({
				off: ["conga", "conga", "made-up"],
				slots: ["weapon", "made-up", null, ...new Array(9).fill("conga")],
				victory: "schadenfreude",
			})
		).toEqual({
			off: ["conga"],
			slots: ["weapon", null, null, ...new Array(5).fill("conga")],
			victory: "schadenfreude",
		});
		expect(cleanTauntBarChoice({ off: [], slots: [], victory: 3 })).toEqual({
			off: [],
			slots: [],
		});
	});

	test("is nothing when it is no bar", () => {
		for (const value of [null, [], "conga", {}, { slots: [] }]) {
			expect(cleanTauntBarChoice(value)).toBeNull();
		}
	});
});

describe("a party member's taunt", () => {
	const steamId = "76561198000009001";
	const other = "76561198000009002";

	test("is read whole, or not at all", () => {
		expect(parsePartyTaunt({ steamId, tauntId: "conga" })).toEqual({
			steamId,
			tauntId: "conga",
		});
		expect(parsePartyTaunt({ steamId, tauntId: "conga", with: other })).toEqual(
			{ steamId, tauntId: "conga", with: other }
		);
		expect(
			parsePartyTaunt({ steamId, tauntId: "conga", with: steamId })
		).toBeNull();
		expect(parsePartyTaunt({ steamId, tauntId: "made-up" })).toBeNull();
		expect(parsePartyTaunt(null)).toBeNull();
	});
});
