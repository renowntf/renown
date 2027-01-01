"use client";

// The Mann Co. Store's cart: the Catalog item ids picked to buy, kept on this
// device so a cart outlives a page change, for the merc who filled it and in
// step between tabs. Nothing is paid until checkout,
// and checkout pays with Australium bars only (purchase/purchase-fx-options.ts has the
// money rule). The pure helpers below say what a cart holds and costs.

import { useEffect, useSyncExternalStore } from "react";

import { isRecord } from "@/lib/api-read";
import { Store } from "@/lib/shared-store";

import type { MeState } from "../cosmetics/me-words";
import type { Owned } from "../lobby/taunts";
import { ownsGood, type StoreGood } from "./store-goods";

const STORAGE_KEY = "renown.store.cart.v1";
/** More than a merc buys in one go, and a lid on what storage can hold. */
export const CART_LIMIT = 40;

const EMPTY: readonly string[] = [];

/** A cart as this device keeps it. */
export interface StoredCart {
	ids: readonly string[];
	/** The Steam ID of the merc who filled it; null when nobody was signed in. */
	owner: string | null;
}

/** Whose cart to show: a Steam ID, null for a visitor, or undefined while
 * nobody can say yet who is there. */
export type CartOwner = string | null | undefined;

const NO_CART: StoredCart = { ids: EMPTY, owner: null };
const cartStore = new Store<StoredCart>(NO_CART);
let cartRead = false;
/** False once this browser refused to keep a cart (private mode). */
let cartKept = true;

function cartIds(value: unknown): readonly string[] {
	if (!Array.isArray(value)) {
		return EMPTY;
	}
	const ids = value.filter(
		(entry): entry is string => typeof entry === "string" && entry !== ""
	);
	return [...new Set(ids)].slice(0, CART_LIMIT);
}

/**
 * A stored cart. A plain list of ids is a cart from before carts had an
 * owner; anything else that is no cart is empty.
 */
export function parseCart(raw: string | null): StoredCart {
	if (!raw) {
		return NO_CART;
	}
	try {
		const value: unknown = JSON.parse(raw);
		if (!isRecord(value)) {
			return { ids: cartIds(value), owner: null };
		}
		return {
			ids: cartIds(value.ids),
			owner: typeof value.owner === "string" ? value.owner : null,
		};
	} catch {
		return NO_CART;
	}
}

/**
 * Whose cart the store works with. A signed-in merc whose Steam ID is not
 * known yet is not a visitor: their cart waits. An account without Steam has
 * no ID to wait for and fills a cart as a visitor does.
 */
export function cartOwner({
	authenticated,
	meState,
	pending,
	steamId,
}: {
	authenticated: boolean;
	meState: MeState;
	/** The browser has not heard yet whether somebody is signed in. */
	pending: boolean;
	steamId: string | null;
}): CartOwner {
	if (!authenticated) {
		return pending ? undefined : null;
	}
	return meState === "steam" ? null : (steamId ?? undefined);
}

/** Why the cart is held back, or null when it is open. */
export function cartHold(owner: CartOwner, opening: boolean): string | null {
	if (owner !== undefined) {
		return null;
	}
	return opening ? "Your cart is still opening" : "Your cart did not open";
}

/** Why nothing more can go in a cart that shows this many items, or null. */
export function cartRefusal(hold: string | null, count: number): string | null {
	return (
		hold ??
		(count >= CART_LIMIT ? `Your cart is full (${CART_LIMIT} items)` : null)
	);
}

/**
 * What a merc sees of the cart on this device: a cart filled before signing
 * in comes along, another merc's cart stays out of sight.
 */
export function cartFor(cart: StoredCart, owner: CartOwner): readonly string[] {
	if (owner === undefined) {
		return EMPTY;
	}
	return cart.owner === null || cart.owner === owner ? cart.ids : EMPTY;
}

/** The cart as storage has it now: another tab may have changed it. */
function freshCart(): StoredCart {
	if (!cartKept) {
		return cartStore.get();
	}
	try {
		return parseCart(window.localStorage.getItem(STORAGE_KEY));
	} catch {
		cartKept = false;
		return cartStore.get();
	}
}

/** Whether the cart still holds an item right now, for an order that is being
 * paid: the merc, or another tab, may have taken it out since. */
export function stillInCart(owner: CartOwner, itemId: string): boolean {
	return cartFor(freshCart(), owner).includes(itemId);
}

function readCart(): void {
	if (cartRead || typeof window === "undefined") {
		return;
	}
	cartRead = true;
	cartStore.set(freshCart());
	window.addEventListener("storage", (event) => {
		// No key: the whole storage was cleared.
		if (event.key === STORAGE_KEY || event.key === null) {
			cartStore.set(freshCart());
		}
	});
}

/** Changes the cart of this merc. With nobody known to own it, or nothing to
 * change, the cart on the device stays as it is: it may be somebody else's. */
export function changeCart(
	owner: CartOwner,
	change: (ids: readonly string[]) => readonly string[]
): void {
	if (owner === undefined) {
		return;
	}
	const before = cartFor(freshCart(), owner);
	const ids = change(before);
	if (ids === before) {
		return;
	}
	const next = { ids, owner };
	cartStore.set(next);
	try {
		window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
	} catch {
		// Storage is off or full: the cart lives for this page only.
		cartKept = false;
	}
}

/**
 * The cart with one more item; the same cart when it is in or full. Items the
 * store no longer shows (`shown` has those it does) make room in a full cart.
 */
export function withItem(
	ids: readonly string[],
	itemId: string,
	shown: readonly string[] = ids
): readonly string[] {
	if (ids.includes(itemId)) {
		return ids;
	}
	const kept =
		ids.length >= CART_LIMIT ? ids.filter((id) => shown.includes(id)) : ids;
	return kept.length >= CART_LIMIT ? ids : [...kept, itemId];
}

export function withoutItem(
	ids: readonly string[],
	itemId: string
): readonly string[] {
	return ids.includes(itemId) ? ids.filter((id) => id !== itemId) : ids;
}

/**
 * The goods a cart can still buy, in the order they went in: an id the store
 * no longer sells, or one the merc has by now, is not in it.
 */
export function cartGoods(
	ids: readonly string[],
	goods: readonly StoreGood[],
	owned: Owned = []
): StoreGood[] {
	const byId = new Map(goods.map((good) => [good.id, good]));
	return ids.flatMap((id) => {
		const good = byId.get(id);
		return good && !ownsGood(good, owned) ? [good] : [];
	});
}

export function cartTotal(goods: readonly StoreGood[]): number {
	return goods.reduce((sum, good) => sum + good.bars, 0);
}

const noCart = () => NO_CART;

/**
 * The cart's item ids, with add and remove, for its owner. `shown` are the ids
 * the store shows in it.
 */
export function useStoreCart(owner: CartOwner): {
	add: (itemId: string, shown: readonly string[]) => void;
	ids: readonly string[];
	remove: (itemId: string) => void;
} {
	const cart = useSyncExternalStore(cartStore.subscribe, cartStore.get, noCart);
	useEffect(() => {
		readCart();
	}, []);
	return {
		add: (itemId, shown) =>
			changeCart(owner, (ids) => withItem(ids, itemId, shown)),
		ids: cartFor(cart, owner),
		remove: (itemId) => changeCart(owner, (ids) => withoutItem(ids, itemId)),
	};
}
