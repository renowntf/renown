// Where you stand in the Mann Co. Store: its tab, and on a tab of items the
// item type. The place is the address's hash, so a link from the Loadout or
// the lobby (store-nav.ts: /mann-co#hat, /mann-co#taunts) opens the right
// tab at the right type, and the bare address opens the store's front page.
//
// The item tabs are the groups of the shelves (shelves.ts):
//   Cosmetics   on your merc: hats, paint, poses, noisemakers
//   Weapons     on your weapons: Australiums, sheens
//   Card        on your card: frames, nameplates, banners, backgrounds,
//               profile effects
//   Lobby       on the site: lobby backgrounds, loading screens (#backgrounds,
//               since #lobby is the item type)

import type { CosmeticKind } from "../cosmetics/types";
import { isKindShelf, type ShelfGroup, shelfOf, shelfOfHash } from "./shelves";

/** A tab that is a grid of Catalog items with an Item Type drop-down. */
export type ItemsTab = "cosmetics" | "weapons" | "card" | "backgrounds";

export type StoreTab = "home" | ItemsTab | "taunts" | "spells" | "mann-co";

export interface StorePlace {
	tab: StoreTab;
	/** On a tab of items: the item type open, or null for every type. */
	type: CosmeticKind | null;
}

/** The item tabs, in the order they stand. */
export const ITEMS_TABS: readonly ItemsTab[] = [
	"cosmetics",
	"weapons",
	"card",
	"backgrounds",
];

const TAB_ORDER: readonly StoreTab[] = [
	"home",
	"cosmetics",
	"taunts",
	"weapons",
	"spells",
	"card",
	"backgrounds",
	"mann-co",
];
const TAB_OF_GROUP: Readonly<Record<ShelfGroup, ItemsTab>> = {
	card: "card",
	merc: "cosmetics",
	site: "backgrounds",
	weapons: "weapons",
};
const HOME: StorePlace = { tab: "home", type: null };
const HASH_MARK = /^#/;

export function isItemsTab(tab: StoreTab): tab is ItemsTab {
	return (ITEMS_TABS as readonly StoreTab[]).includes(tab);
}

/** The tab an item type is sold on. */
export function itemsTabOf(type: CosmeticKind): ItemsTab {
	return TAB_OF_GROUP[shelfOf(type).group];
}

/**
 * The tabs that stand, in the Loadout's order of shelves: Home, then what
 * goes on your merc, on your weapons, on your card and on the site, then what
 * Mann Co. sells for money.
 */
export function standingTabs(stock: {
	/** The tabs of items that have something for sale. */
	items: readonly ItemsTab[];
	money: boolean;
	spells: boolean;
	taunts: boolean;
}): StoreTab[] {
	const stands: Readonly<Record<StoreTab, boolean>> = {
		backgrounds: stock.items.includes("backgrounds"),
		card: stock.items.includes("card"),
		cosmetics: stock.items.includes("cosmetics"),
		home: true,
		"mann-co": stock.money,
		spells: stock.spells,
		taunts: stock.taunts,
		weapons: stock.items.includes("weapons"),
	};
	return TAB_ORDER.filter((tab) => stands[tab]);
}

export function storePlaceOfHash(hash: string): StorePlace {
	const value = hash.replace(HASH_MARK, "");
	if (
		value === "mann-co" ||
		value === "spells" ||
		value === "taunts" ||
		value === "weapons" ||
		value === "card" ||
		value === "backgrounds"
	) {
		return { tab: value, type: null };
	}
	const shelf = shelfOfHash(hash);
	// #cosmetics, and the #items address of the store's first days.
	if (shelf === "cosmetics" || value === "items") {
		return { tab: "cosmetics", type: null };
	}
	return shelf && isKindShelf(shelf)
		? { tab: itemsTabOf(shelf), type: shelf }
		: HOME;
}

/** The hash for a place, with its mark; the front page has none. */
export function storeHashOf(place: StorePlace): string {
	if (place.tab === "home") {
		return "";
	}
	return isItemsTab(place.tab)
		? `#${place.type ?? place.tab}`
		: `#${place.tab}`;
}
