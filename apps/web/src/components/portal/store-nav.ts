// Moving between the Store and the Loadout from anywhere in the portal. The
// Store sells and the Loadout is where you wear what you own; both show the
// same shelves in the same order (shelves.ts), and each links across to the
// other's shelf.
//
// A shelf is the address's hash (/mann-co#taunts, /loadout#hat). The portal
// is one component (use-portal-nav.ts), so moving is an event it listens for
// rather than a Next.js navigation.

import type { ShelfId } from "./shelves";

/** The Store's own shelf for what is sold for money, shown only while
 * something is listed. */
export type StoreShelf = ShelfId | "mann-co";

/** The event use-portal-nav.ts answers: open the screen at this address. */
export const PORTAL_GO_EVENT = "renown:go";

export function storeHref(shelf: StoreShelf): string {
	return `/mann-co#${shelf}`;
}

/** A Loadout shelf, with an item picked when one is given. */
export function loadoutHref(shelf: ShelfId, itemId?: string): string {
	return `/loadout${itemId ? `?item=${encodeURIComponent(itemId)}` : ""}#${shelf}`;
}

/** Opens a portal address. */
export function goTo(href: string) {
	window.dispatchEvent(new CustomEvent(PORTAL_GO_EVENT, { detail: href }));
}

export function openStore(shelf: StoreShelf) {
	goTo(storeHref(shelf));
}

export function openLoadout(shelf: ShelfId, itemId?: string) {
	goTo(loadoutHref(shelf, itemId));
}
