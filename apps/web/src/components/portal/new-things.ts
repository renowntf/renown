// The names new things go by in the "!" marks (shell/new-marks.ts), one per
// thing wherever it is shown: a token is "token-<key>" in the backpack and
// in the Collector's Book, so looking at it in one place takes the mark in
// both. Built from the player's record only, never from a preview.

import type { PortalSnapshot } from "@renown/game-data";
import { SPELLS } from "@renown/game-data";

import { chapterItems } from "./collector-book-helpers";
import type { BookChapter, TokenInventory } from "./collector-book-types";

/** The backpack's badges, spells, weapon spells and tokens, as items-view.tsx
 * lists them (robot heads come on their own, from their API). */
export function backpackThingIds(
	snapshot: PortalSnapshot,
	inventory: TokenInventory
): string[] {
	const spells = new Set(SPELLS.map((spell) => spell.id));
	const shop = new Set(snapshot.spellShop.map((item) => item.id));
	return [
		...snapshot.profile.badges.map((badge) => `badge-${badge}`),
		...snapshot.profile.spellTokens
			.filter((id) => spells.has(id))
			.map((id) => `spell-${id}`),
		...snapshot.profile.ownedSpellItems
			.filter((id) => shop.has(id))
			.map((id) => `weapon-spell-${id}`),
		...Object.entries(inventory)
			.filter(([, count]) => count > 0)
			.map(([key]) => `token-${key}`),
	];
}

/** A Book item's name as a thing: a weapon spell's imprint is the weapon
 * spell in the backpack. */
export function bookThing(itemId: string): string {
	return itemId.startsWith("imprint-")
		? `weapon-spell-${itemId.slice("imprint-".length)}`
		: itemId;
}

/** The things a chapter of the Book holds: what is collected in it. */
export function bookThingIds(chapter: BookChapter | undefined): string[] {
	return chapter
		? chapterItems(chapter)
				.filter((item) => item.owned)
				.map((item) => bookThing(item.id))
		: [];
}

/** A cosmetic the merc owns, by its Catalog id (the Book uses the same). */
export function cosmeticThing(itemId: string): string {
	return `cosmetic-${itemId}`;
}

/** A daily order or weekly operation in the contract drawer. */
export function orderThing(contractId: string): string {
	return `order-${contractId}`;
}

/** A season contract. */
export function seasonContractThing(contractId: string): string {
	return `season-contract-${contractId}`;
}

/** A good on a Mann Co. Store shelf, by its Catalog id. */
export function storeThing(goodId: string): string {
	return `store-${goodId}`;
}
