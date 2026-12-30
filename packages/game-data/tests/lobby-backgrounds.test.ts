import { describe, expect, test } from "bun:test";

import {
	COSMETIC_CATALOG,
	COSMETIC_SLOTS,
	cleanCosmeticLoadout,
	cosmeticEarnRule,
	cosmeticItem,
	findMapById,
	MVM_MISSIONS,
	SHOP_ITEMS,
	unsoldBackground,
	unsoldBackgroundKeys,
	WORKSHOP_MISSIONS,
} from "../src/index";

// The lobby and loading backgrounds: the ones on sale in the Mann Co.
// Catalog, and the ones that are never sold.

const SLOTS = ["lobby", "loading"] as const;
const onSale = COSMETIC_CATALOG.filter(
	(item) => item.kind === "lobby" || item.kind === "loading"
);

describe("backgrounds on sale", () => {
	test("both slots have some, each a TF2 menu picture in its own slot", () => {
		for (const slot of SLOTS) {
			expect(COSMETIC_SLOTS).toContain(slot);
			expect(onSale.some((item) => item.kind === slot)).toBe(true);
		}
		for (const item of onSale) {
			const file = item.id.replace(`${item.kind}-menu-`, "");
			expect(item.id).toBe(`${item.kind}-menu-${file}`);
			expect(item.image).toBe(`/assets/tf2/menu/${file}.webp`);
			expect(item.blurb.length).toBeGreaterThan(0);
		}
	});

	test("cost what a map postcard costs, in bars, never money", () => {
		const postcard = cosmeticItem("banner-decoy")?.source;
		expect(postcard?.kind).toBe("bars");
		const shop = new Set(SHOP_ITEMS.map((item) => item.id));
		for (const item of onSale) {
			expect(item.source as unknown).toEqual(postcard);
			expect(cosmeticEarnRule(item)).toBeUndefined();
			expect(shop.has(item.id)).toBe(false);
		}
	});

	test("no standard issue, map view or live 3D map is on sale", () => {
		for (const slot of SLOTS) {
			for (const key of unsoldBackgroundKeys(slot)) {
				expect(cosmeticItem(key)).toBeUndefined();
			}
		}
		expect(cosmeticItem("lobby-mission-site")).toBeUndefined();
		expect(cosmeticItem("loading-main-menu")).toBeUndefined();
	});
});

describe("backgrounds that are never sold", () => {
	test("a map view takes its place in the pool, on a map with that many missions", () => {
		expect(unsoldBackground("lobby", "lobby-decoy")).toEqual({
			kind: "clears",
			map: "mvm_decoy",
			step: 1,
		});
		expect(unsoldBackground("lobby", "lobby-decoy-3")).toEqual({
			kind: "clears",
			map: "mvm_decoy",
			step: 3,
		});
		const missions = [...MVM_MISSIONS, ...WORKSHOP_MISSIONS];
		for (const key of unsoldBackgroundKeys("lobby")) {
			const needs = unsoldBackground("lobby", key);
			if (needs?.kind === "clears") {
				expect(findMapById(needs.map)).toBeDefined();
				expect(needs.step).toBeLessThanOrEqual(
					missions.filter((mission) => mission.mapId === needs.map).length
				);
			}
		}
	});

	test("standard issue takes nothing; a default or an unknown key is none", () => {
		expect(unsoldBackground("lobby", "lobby-menu-mvm")).toEqual({
			kind: "standard",
		});
		expect(unsoldBackground("loading", "loading-site-photo")).toEqual({
			kind: "standard",
		});
		for (const key of [
			"lobby-mission-site",
			"lobby-menu-2fort",
			"lobby-decoy-8",
			"loading-menu-mvm",
			"",
			null,
		]) {
			expect(unsoldBackground("lobby", key)).toBeUndefined();
		}
		expect(unsoldBackground("banner", "lobby-decoy")).toBeUndefined();
	});
});

describe("a loadout with backgrounds", () => {
	test("keeps a background in its own slot only", () => {
		const worn = {
			loading: "loading-menu-tough-break",
			lobby: "lobby-decoy-2",
		};
		expect(cleanCosmeticLoadout(worn)).toEqual(worn);
		expect(
			cleanCosmeticLoadout({
				banner: "lobby-decoy",
				loading: "lobby-menu-2fort",
				lobby: "lobby-mission-site",
			})
		).toEqual({});
	});
});
