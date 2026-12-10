"use client";

// The Mann Co. Store's cart: the Catalog item ids picked to buy, kept on this
// device so a cart outlives a page change. Nothing is paid until checkout,
// and checkout pays with Australium bars only (purchase/purchase-fx-options.ts has the
// money rule). The pure helpers below say what a cart holds and costs.

import { useEffect, useSyncExternalStore } from "react";

import { Store } from "@/lib/shared-store";

import type { Owned } from "../lobby/taunts";
import { ownsGood, type StoreGood } from "./store-goods";

const STORAGE_KEY = "renown.store.cart.v1";
/** More than a merc buys in one go, and a lid on what storage can hold. */
export const CART_LIMIT = 40;

const EMPTY: readonly string[] = [];
const cartStore = new Store<readonly string[]>(EMPTY);
let cartRead = false;

/** A stored cart as ids: anything that is not a list of strings is empty. */
export function parseCart(raw: string | null): readonly string[] {
	if (!raw) {
		return EMPTY;
	}
	try {
		const value: unknown = JSON.parse(raw);
		if (!Array.isArray(value)) {
			return EMPTY;
		}
		const ids = value.filter(
			(entry): entry is string => typeof entry === "string" && entry !== ""
		);
		return [...new Set(ids)].slice(0, CART_LIMIT);
	} catch {
		return EMPTY;
	}
}

function readCart(): void {
	if (cartRead || typeof window === "undefined") {
		return;
	}
	cartRead = true;
	try {
		cartStore.set(parseCart(window.localStorage.getItem(STORAGE_KEY)));
	} catch {
		// Storage is off (private mode): the cart lives for this page only.
	}
}

function writeCart(ids: readonly string[]): void {
	cartStore.set(ids.length === 0 ? EMPTY : ids);
	try {
		window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
	} catch {
		// See readCart.
	}
}

/** The cart with one more item; the same cart when it is in or full. */
export function withItem(
	ids: readonly string[],
	itemId: string
): readonly string[] {
	return ids.includes(itemId) || ids.length >= CART_LIMIT
		? ids
		: [...ids, itemId];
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

const noCart = () => EMPTY;

/** The cart's item ids, with add, remove and clear. */
export function useStoreCart(): {
	add: (itemId: string) => void;
	clear: () => void;
	ids: readonly string[];
	remove: (itemId: string) => void;
} {
	const ids = useSyncExternalStore(cartStore.subscribe, cartStore.get, noCart);
	useEffect(() => {
		readCart();
	}, []);
	return {
		add: (itemId) => writeCart(withItem(cartStore.get(), itemId)),
		clear: () => writeCart(EMPTY),
		ids,
		remove: (itemId) => writeCart(withoutItem(cartStore.get(), itemId)),
	};
}
