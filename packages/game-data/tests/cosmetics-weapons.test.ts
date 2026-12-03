import { describe, expect, test } from "bun:test";

import {
	AUSTRALIUM_MASTERY_RANK,
	AUSTRALIUM_WEAPONS,
	australiumItemId,
	australiumWeapon,
	BATTLE_PASS_THEME_IDS,
	COSMETIC_CATALOG,
	COSMETIC_SLOTS,
	cosmeticEarnRule,
	cosmeticItem,
	isCosmeticSlot,
	passForSeason,
	SHOP_ITEMS,
	WEAPON_RANKS,
	weaponById,
	weaponForDefindex,
} from "../src/index";

// Killstreak sheens and Australium weapons in the Mann Co. Catalog.

const sheens = COSMETIC_CATALOG.filter((item) => item.kind === "sheen");
const gold = COSMETIC_CATALOG.filter((item) => item.kind === "australium");

describe("killstreak sheens", () => {
	test("TF2's seven, numbered 1 to 7, each in the sheen slot", () => {
		expect(sheens.map((item) => item.sheen)).toEqual([1, 2, 3, 4, 5, 6, 7]);
		expect(COSMETIC_SLOTS).toContain("sheen");
		for (const item of sheens) {
			expect(
				item.color === "team" || /^#[0-9A-F]{6}$/.test(item.color ?? "")
			).toBe(true);
		}
		expect(
			sheens.filter((item) => item.color === "team").map((item) => item.id)
		).toEqual(["sheen-team-shine"]);
	});

	test("sold for metal and paid by the season pass, never for money", () => {
		for (const item of sheens) {
			expect(item.source.kind).toBe("metal");
			expect(cosmeticEarnRule(item)).toEqual({
				itemId: item.id,
				type: "rewardGrant",
			});
		}
		const shop = SHOP_ITEMS.map((item) =>
			`${item.id} ${item.name}`.toLowerCase()
		);
		expect(shop.filter((line) => line.includes("sheen"))).toEqual([]);
	});

	test("every sheen a season pass pays is a catalog sheen, in the free column", () => {
		let seen = 0;
		for (const [index, theme] of BATTLE_PASS_THEME_IDS.entries()) {
			const pass = passForSeason(
				{
					id: `season-${index + 1}`,
					number: index + 1,
					startDate: "2027-01-01",
				},
				{ theme }
			);
			for (const reward of pass.rewards.filter(
				(entry) => entry.kind === "sheen"
			)) {
				seen += 1;
				expect(reward.track).toBe("free");
				expect(cosmeticItem(reward.cosmeticId)?.kind).toBe("sheen");
				expect(cosmeticItem(reward.cosmeticId)?.name).toContain(reward.label);
			}
		}
		expect(seen).toBeGreaterThan(0);
	});
});

describe("Australium weapons", () => {
	test("nineteen, each a weapon of the roster and of its class", () => {
		expect(gold).toHaveLength(19);
		expect(AUSTRALIUM_WEAPONS).toHaveLength(19);
		for (const entry of AUSTRALIUM_WEAPONS) {
			const weapon = weaponById(entry.weapon);
			expect({ found: weapon !== undefined, id: entry.weapon }).toEqual({
				found: true,
				id: entry.weapon,
			});
			expect(weapon?.name).toBe(entry.name);
			expect([...(weapon?.classes ?? [])]).toEqual([entry.classId as never]);
			// The gold definition counts as that weapon: its own, or for a
			// stock weapon its Upgradeable copy.
			expect(weaponForDefindex(entry.defindex)?.id).toBe(entry.weapon);
			expect(entry.stock).toBe(weapon?.defindex !== entry.defindex);
		}
		expect(
			new Set(AUSTRALIUM_WEAPONS.map((entry) => entry.defindex)).size
		).toBe(19);
	});

	test("no equip slot, a metal price, and mastering the weapon pays it too", () => {
		expect(isCosmeticSlot("australium")).toBe(false);
		expect(AUSTRALIUM_MASTERY_RANK).toBe(WEAPON_RANKS.length);
		for (const item of gold) {
			const entry = australiumWeapon(item.id);
			expect(item.id).toBe(australiumItemId(entry?.weapon ?? ""));
			expect(item.source.kind).toBe("metal");
			expect(item.classes).toEqual([entry?.classId ?? ""]);
			expect(cosmeticEarnRule(item)).toEqual({
				rank: AUSTRALIUM_MASTERY_RANK,
				type: "weaponMastery",
				weapon: entry?.weapon ?? "",
			});
		}
		expect(australiumWeapon("paint-australium-gold")).toBeUndefined();
	});

	test("catalog ids stay unique", () => {
		const ids = COSMETIC_CATALOG.map((item) => item.id);
		expect(new Set(ids).size).toBe(ids.length);
	});
});
