// Which shelves the Store shows. The Store is for buying only, so a shelf
// stands only while it has something for sale (STRUCTURE.md of the Store and
// Loadout, 7 Dec 2026):
//   cosmetic shelves   while the Catalog sells that kind for metal; until the
//                      Catalog answers, every kind that is ever sold stands
//   Taunts             while the Catalog sells a taunt for metal (R-03: no
//                      empty taunt shelf pointing at nothing)
//   Spells             spellShelf below: with Buy while the web sells
//                      spells; with prices and the game's menu while the
//                      web does not and the play gate says open; else none
//   Mann Co.           while the server lists something for money
// No markup here, so the rule is tested on its own (store-shelves.test.ts).

import type { CosmeticItem } from "../cosmetics/types";
import type { PlayGate } from "../enlistment";
import type { TauntSource } from "../lobby/taunt-offers";
import { tauntOffers } from "../lobby/taunt-offers";
import { forSale } from "./locker-view-state";
import type { ShelfTab } from "./shelf-tabs";
import { isKindShelf, SHELVES } from "./shelves";
import type { StoreShelf } from "./store-nav";

/** What Mann Co. has for sale right now, shelf by shelf. */
export interface StoreStock {
	/** Items sold for metal, by cosmetic kind; null until the Catalog answers. */
	cosmetics: ReadonlyMap<string, number> | null;
	/** Whether the server lists the pass or anything else for money. */
	money: boolean;
	/** The Spells shelf, or null while it is hidden (spellShelf). */
	spells: SpellShelf | null;
	/** Taunts the Catalog sells for metal. */
	taunts: number;
}

/**
 * How the Spells shelf stands. "buy": the page sells the spells (Buy, then
 * the weapon). "in-game": the page shows the spells and their prices and says
 * where the game sells them (SPELL_SHOP_IN_GAME_LINE), with no button.
 */
export type SpellShelfMode = "buy" | "in-game";

/** A Spells shelf that stands: how it sells and how many spells it shows. */
export interface SpellShelf {
	count: number;
	mode: SpellShelfMode;
}

/**
 * The CEO's rule for the Spells shelf (8 Dec 2026). It never shows a price
 * list with no way to buy:
 *   web buying on, spells listed        "buy"
 *   web buying off, spells listed and
 *   the play gate answered open         "in-game" (the servers sell them)
 *   anything else, including the gate
 *   still asking or failing             hidden (null)
 * The gate is the one status source (R-09), so nothing flashes while it is
 * asked: the shelf comes only with its answer.
 */
export function spellShelf({
	entries,
	gate,
	webBuying,
}: {
	/** How many spells the server's spell shop lists. */
	entries: number;
	gate: PlayGate;
	/** The server sells spells on the web (RENOWN_WEB_SPELL_PURCHASES=on). */
	webBuying: boolean;
}): SpellShelf | null {
	if (entries <= 0) {
		return null;
	}
	if (webBuying) {
		return { count: entries, mode: "buy" };
	}
	if (gate.status === "ready" && gate.open) {
		return { count: entries, mode: "in-game" };
	}
	return null;
}

/** How many of each cosmetic kind the Catalog sells for metal. */
export function cosmeticStock(
	items: readonly CosmeticItem[]
): ReadonlyMap<string, number> {
	const counts = new Map<string, number>();
	for (const item of items) {
		if (forSale(item)) {
			counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1);
		}
	}
	return counts;
}

/** How many taunts the Catalog sells for metal, whoever owns them. */
export function tauntStock(sources: ReadonlyMap<string, TauntSource>): number {
	return tauntOffers([], sources).filter((offer) => offer.state === "sale")
		.length;
}

/** The Store's shelves, in the Loadout's order, each with its count. */
export function storeTabs(stock: StoreStock): ShelfTab<StoreShelf>[] {
	const tabs: ShelfTab<StoreShelf>[] = [];
	for (const shelf of SHELVES) {
		if (!shelf.sold) {
			continue;
		}
		if (isKindShelf(shelf.id)) {
			const count = stock.cosmetics?.get(shelf.id);
			if (stock.cosmetics && !count) {
				continue;
			}
			tabs.push({ ...shelf, count });
		} else if (shelf.id === "taunts") {
			if (stock.taunts > 0) {
				tabs.push({ ...shelf, count: stock.taunts });
			}
		} else if (stock.spells) {
			tabs.push({ ...shelf, count: stock.spells.count });
		}
	}
	if (stock.money) {
		tabs.push({ group: "lead", id: "mann-co", label: "Mann Co." });
	}
	return tabs;
}
