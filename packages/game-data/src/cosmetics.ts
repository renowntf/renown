// Cosmetics: the Mann Co. Catalog and everything a merc can earn to show off,
// shared by the API and the site. The design is in the docs
// (apps/fumadocs/content/docs/cosmetics.mdx); the API answers in
// cosmetics-api.mdx.
//
// Money rule: metal only, counted in Scrap (3 Scrap = 1 Reclaimed, 9 Scrap =
// 1 Refined), earned in play. No item has a dollar price and nothing here
// changes combat. Rare items (unusual effects, Australium name paint, Strange
// ranks) are never sold: they are earned, and every earned item carries a
// rule the API reads to grant it. Killstreak sheens and Australium weapons
// (cosmetics/weapons.ts) are on the shelf for metal and are paid by play too
// (`alsoEarned`): a season pass reward, or mastering the weapon.
//
// This file and cosmetics/ import nothing else, so the server and the site
// keep the same copy. The shapes are in cosmetics/types.ts, metal in
// cosmetics/metal.ts, and the item tables in the other cosmetics/ files.
// Names and ids that mirror other game-data lists (achievement titles,
// Collector milestones, class mastery, season medals, drive and daily duty
// rewards) are checked against those lists by the server tests.

import {
	backdrops,
	banners,
	frames,
	nameplates,
	profileEffects,
} from "./cosmetics/card";
import {
	animatedPoses,
	counters,
	models,
	noisemakers,
	poses,
	stickers,
	useful,
} from "./cosmetics/extras";
import { hats, paints, unusuals } from "./cosmetics/looks";
import { levelItems, smissmasContractItems } from "./cosmetics/rewards";
import { titles } from "./cosmetics/titles";
import {
	COSMETIC_SLOTS,
	type CosmeticEarnRule,
	type CosmeticItem,
	type CosmeticLoadout,
} from "./cosmetics/types";
import { australiums, sheens } from "./cosmetics/weapons";

export * from "./cosmetics/metal";
export * from "./cosmetics/strange-ranks";
export * from "./cosmetics/types";
export * from "./cosmetics/weapons";

/** Every item in the cosmetics doc. */
export const COSMETIC_CATALOG: readonly CosmeticItem[] = [
	...paints,
	...titles,
	...hats,
	...frames,
	...backdrops,
	...unusuals,
	...profileEffects,
	...nameplates,
	...banners,
	...noisemakers,
	...poses,
	...models,
	...animatedPoses,
	...useful,
	...counters,
	...stickers,
	...smissmasContractItems,
	...levelItems,
	...sheens,
	...australiums,
];

const CATALOG_BY_ID: ReadonlyMap<string, CosmeticItem> = new Map(
	COSMETIC_CATALOG.map((item) => [item.id, item])
);

/** One catalog item by id. */
export function cosmeticItem(id: unknown): CosmeticItem | undefined {
	return typeof id === "string" ? CATALOG_BY_ID.get(id) : undefined;
}

/**
 * The rule play pays an item by: an earned item's own rule, or the
 * `alsoEarned` rule of an item that is on the shelf too. Undefined for an
 * item only metal buys, and for a free one.
 */
export function cosmeticEarnRule(
	item: CosmeticItem
): CosmeticEarnRule | undefined {
	return item.source.kind === "earned"
		? item.source.rule
		: item.alsoEarned?.rule;
}

/** The ids every merc owns without doing anything. */
export const FREE_COSMETIC_IDS: readonly string[] = COSMETIC_CATALOG.filter(
	(item) => item.source.kind === "free"
).map((item) => item.id);

/**
 * A loadout with only items that exist and fit their slot, in slot order.
 * Anything else (an unknown slot, a retired item) is dropped.
 */
export function cleanCosmeticLoadout(value: unknown): CosmeticLoadout {
	const loadout: CosmeticLoadout = {};
	if (value === null || typeof value !== "object" || Array.isArray(value)) {
		return loadout;
	}
	const slots = value as Record<string, unknown>;
	for (const slot of COSMETIC_SLOTS) {
		const item = cosmeticItem(slots[slot]);
		if (item && item.kind === slot) {
			loadout[slot] = item.id;
		}
	}
	return loadout;
}
