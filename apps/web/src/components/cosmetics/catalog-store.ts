"use client";

// The cosmetics Catalog, asked for once per page and shared by every card,
// row and locker on screen, with the Catalog's taunts and every entry's
// source beside it.

import { useEffect, useSyncExternalStore } from "react";

import { Store } from "@/lib/shared-store";

import {
	type Answer,
	ERROR,
	LOADING,
	loadingSnapshot,
	MISSING,
} from "./cosmetics-answer";
import { askCosmetics } from "./cosmetics-request";
import {
	parseCatalog,
	parseCatalogSources,
	parseTauntSources,
} from "./parse-cosmetics";
import type { CosmeticItem, CosmeticSource } from "./types";

const catalogStore = new Store<Answer<readonly CosmeticItem[]>>(LOADING);
/** No sources: before the Catalog answers. Taunts are no CosmeticItem (no
 * equip slot), so their sources are kept apart. */
const NO_SOURCES: ReadonlyMap<string, CosmeticSource> = new Map();
const tauntSourcesStore = new Store(NO_SOURCES);
/** Every Catalog entry's source, by item id (lobby backgrounds read theirs). */
const catalogSourcesStore = new Store(NO_SOURCES);
let catalogAsked = false;

/** Asks for the Catalog, unless it is asked for or here already. */
export function loadCatalog(): void {
	if (catalogAsked) {
		return;
	}
	catalogAsked = true;
	askCosmetics("")
		.then((reply) => {
			if (reply?.status === 404) {
				catalogStore.set(MISSING);
				return;
			}
			const items = reply?.ok ? parseCatalog(reply.answer) : null;
			if (!items) {
				// Asked again by the next card that mounts.
				catalogAsked = false;
				catalogStore.set(ERROR);
				return;
			}
			tauntSourcesStore.set(parseTauntSources(reply?.answer));
			catalogSourcesStore.set(parseCatalogSources(reply?.answer));
			catalogStore.set({ data: items, status: "ready" });
		})
		.catch(() => {
			catalogAsked = false;
			catalogStore.set(ERROR);
		});
}

/** Asks again for a Catalog that did not come: a shelf's "Try again". */
export function reloadCatalog(): void {
	const { status } = catalogStore.get();
	if (status === "loading" || status === "ready") {
		return;
	}
	catalogAsked = false;
	catalogStore.set(LOADING);
	loadCatalog();
}

/** A Catalog item by id, once the Catalog has answered. */
export function catalogItem(itemId: string): CosmeticItem | undefined {
	const catalog = catalogStore.get();
	return catalog.status === "ready"
		? catalog.data.find((item) => item.id === itemId)
		: undefined;
}

/** How the Catalog says an item is had: a card item's, a taunt's, or that of
 * an entry with no card slot (a pose's animated upgrade). */
export function sourceOf(itemId: string): CosmeticSource | undefined {
	return (
		catalogItem(itemId)?.source ??
		tauntSourcesStore.get().get(itemId) ??
		catalogSourcesStore.get().get(itemId)
	);
}

const noSources = () => NO_SOURCES;

/** The Catalog's taunts, by item id; empty until the Catalog has answered. */
export function useTauntSources(): ReadonlyMap<string, CosmeticSource> {
	const sources = useSyncExternalStore(
		tauntSourcesStore.subscribe,
		tauntSourcesStore.get,
		noSources
	);
	useEffect(() => {
		loadCatalog();
	}, []);
	return sources;
}

/** Every Catalog entry's source, by item id; empty until the Catalog has
 * answered. */
export function useCatalogSources(): ReadonlyMap<string, CosmeticSource> {
	const sources = useSyncExternalStore(
		catalogSourcesStore.subscribe,
		catalogSourcesStore.get,
		noSources
	);
	useEffect(() => {
		loadCatalog();
	}, []);
	return sources;
}

/** The Catalog: loading, ready, missing (an API without cosmetics) or error. */
export function useCosmeticCatalog(): Answer<readonly CosmeticItem[]> {
	const answer = useSyncExternalStore(
		catalogStore.subscribe,
		catalogStore.get,
		loadingSnapshot
	);
	useEffect(() => {
		loadCatalog();
	}, []);
	return answer;
}
