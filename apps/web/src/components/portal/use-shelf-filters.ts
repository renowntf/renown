"use client";

// The class, order and page of the Mann Co. Store's shelves, kept in the
// address and the class and order in this browser too (store-filters.ts). A
// pick changes the step the merc is on, so Back never walks through filters.

import { useSyncExternalStore } from "react";

import { openingShelf, type ShelfFilters, shelfSearch } from "./store-filters";
import { PORTAL_GO_EVENT } from "./store-nav";

const STORAGE_KEY = "renown.store.shelf.v1";

const listeners = new Set<() => void>();
/** What this browser kept, read once per page. */
let kept: string | null | undefined;

/** Tells the shelves that the address changed. */
export function tellShelf(): void {
	for (const listener of listeners) {
		listener();
	}
}

function subscribe(listener: () => void): () => void {
	// The portal changes the address in its own listener, so read it after.
	const later = () => {
		window.setTimeout(listener, 0);
	};
	listeners.add(listener);
	window.addEventListener("popstate", listener);
	window.addEventListener(PORTAL_GO_EVENT, later);
	return () => {
		listeners.delete(listener);
		window.removeEventListener("popstate", listener);
		window.removeEventListener(PORTAL_GO_EVENT, later);
	};
}

function keptText(): string | null {
	if (kept === undefined) {
		try {
			kept = window.localStorage.getItem(STORAGE_KEY);
		} catch {
			kept = null;
		}
	}
	return kept;
}

/** The filters now, as a search text: the same text means the same shelf. */
export function shelfNow(): string {
	return shelfSearch("", openingShelf(window.location.search, keptText()));
}

/** Changes the filters. The shelf opens on its first page unless one is asked. */
export function changeShelf(change: Partial<ShelfFilters>): void {
	const next = { ...openingShelf(shelfNow(), null), page: 0, ...change };
	kept = shelfSearch("", { ...next, page: 0 });
	try {
		window.localStorage.setItem(STORAGE_KEY, kept);
	} catch {
		// Storage refused: the address still holds them.
	}
	const { hash, pathname, search } = window.location;
	window.history.replaceState(
		window.history.state,
		"",
		`${pathname}${shelfSearch(search, next)}${hash}`
	);
	tellShelf();
}

export function useShelfFilters(): ShelfFilters {
	const text = useSyncExternalStore(subscribe, shelfNow, () => "");
	return openingShelf(text, null);
}
