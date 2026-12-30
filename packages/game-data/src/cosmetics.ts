// Cosmetics: the Mann Co. Catalog and everything a merc can earn to show off,
// shared by the API and the site. The design is in the docs
// (apps/fumadocs/content/docs/cosmetics.mdx); the API answers in
// cosmetics-api.mdx.
//
// Money rule: Australium bars only, one whole number, earned in play. No
// item has a dollar price and nothing here changes combat. Rare items
// (unusual effects, Australium name paint, Strange ranks) are never sold:
// they are earned, and every earned item carries a rule the API reads to
// grant it. Killstreak sheens and Australium weapons (cosmetics/weapons.ts)
// are on the shelf for bars and are paid by play too (`alsoEarned`): a
// season pass reward, or mastering the weapon. The lobby and loading
// backgrounds on sale (cosmetics/backgrounds.ts) are bars only; the ones no
// merc buys, standard issue and map views, are in lobby-backgrounds.ts.
//
// The server and the site read this same copy. The shapes are in
// cosmetics/types.ts, bars in cosmetics/bars.ts, and the item tables in the
// other cosmetics/ files. The season pass's free items come from the pass
// itself (cosmetics/pass-items.ts), so a claimed one always has its item.
// Names and ids that mirror other game-data lists (achievement titles,
// Collector milestones, class mastery, season medals, drive and daily duty
// rewards) are checked against those lists by the server tests.

import { avatars } from "./cosmetics/avatars";
import { backgrounds } from "./cosmetics/backgrounds";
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
import { keepsakes } from "./cosmetics/keepsakes";
import { hats, paints, unusuals } from "./cosmetics/looks";
import { withPassItems } from "./cosmetics/pass-items";
import { levelItems, smissmasContractItems } from "./cosmetics/rewards";
import { taunts } from "./cosmetics/taunts";
import { titles } from "./cosmetics/titles";
import { CUSTOM_TITLE_ID } from "./cosmetics/titles-custom";
import {
	COSMETIC_SLOTS,
	type CosmeticEarnRule,
	type CosmeticItem,
	type CosmeticLoadout,
} from "./cosmetics/types";
import { australiums, sheens } from "./cosmetics/weapons";
import { unsoldBackground } from "./lobby-backgrounds";

export { avatarClassOf } from "./cosmetics/avatars";
export * from "./cosmetics/bars";
export * from "./cosmetics/poses";
export * from "./cosmetics/strange-ranks";
export {
	CLASS_TAUNT_ID,
	cleanTauntBarChoice,
	hasTaunt,
	isPartnerTaunt,
	isTauntId,
	isTouchTaunt,
	TAUNT_ALSO_WITH,
	TAUNT_BAR_SLOTS,
	type TauntBarChoice,
	tauntItemsOf,
} from "./cosmetics/taunts";
export * from "./cosmetics/titles-custom";
export * from "./cosmetics/types";
export * from "./cosmetics/weapons";

/** Every item in the cosmetics doc. */
export const COSMETIC_CATALOG: readonly CosmeticItem[] = withPassItems([
	...paints,
	...titles,
	...hats,
	...frames,
	...backdrops,
	...avatars,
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
	...taunts,
	...backgrounds,
	...keepsakes,
]);

const CATALOG_BY_ID: ReadonlyMap<string, CosmeticItem> = new Map(
	COSMETIC_CATALOG.map((item) => [item.id, item])
);

/** One catalog item by id. */
export function cosmeticItem(id: unknown): CosmeticItem | undefined {
	return typeof id === "string" ? CATALOG_BY_ID.get(id) : undefined;
}

/** The title a look shows: the merc's own words on a custom title, else the
 * title's name. Null without one. */
export function wornTitleName(
	look: CosmeticLoadout | undefined
): string | null {
	if (look?.title === CUSTOM_TITLE_ID) {
		return look.titleText ?? null;
	}
	const title = cosmeticItem(look?.title);
	return title?.kind === "title" ? title.name : null;
}

/**
 * The rule play pays an item by: an earned item's own rule, or the
 * `alsoEarned` rule of an item that is on the shelf too. Undefined for an
 * item only bars buy, and for a free one.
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
 * A loadout with only items that exist and fit their slot, in slot order,
 * and the backgrounds that are never sold in theirs.
 * Anything else (an unknown slot, a retired item) is dropped.
 */
export function cleanCosmeticLoadout(value: unknown): CosmeticLoadout {
	const loadout: CosmeticLoadout = {};
	if (value === null || typeof value !== "object" || Array.isArray(value)) {
		return loadout;
	}
	const slots = value as Record<string, unknown>;
	for (const slot of COSMETIC_SLOTS) {
		const id = slots[slot];
		if (
			typeof id === "string" &&
			(cosmeticItem(id)?.kind === slot || unsoldBackground(slot, id))
		) {
			loadout[slot] = id;
		}
	}
	return loadout;
}
