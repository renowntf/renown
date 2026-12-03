"use client";

// The cosmetics Catalog, asked for once per page and shared by every card,
// row and locker on screen, with the Catalog's taunts beside it.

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
import { parseCatalog, parseTauntSources } from "./parse-cosmetics";
import type { CosmeticItem, CosmeticSource } from "./types";

const catalogStore = new Store<Answer<readonly CosmeticItem[]>>(LOADING);
/** The Catalog's taunts, by item id: they are no CosmeticItem (no card slot). */
const NO_TAUNTS: ReadonlyMap<string, CosmeticSource> = new Map();
const tauntSourcesStore = new Store(NO_TAUNTS);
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
			catalogStore.set({ data: items, status: "ready" });
		})
		.catch(() => {
			catalogAsked = false;
		});
}

/** A Catalog item by id, once the Catalog has answered. */
export function catalogItem(itemId: string): CosmeticItem | undefined {
	const catalog = catalogStore.get();
	return catalog.status === "ready"
		? catalog.data.find((item) => item.id === itemId)
		: undefined;
}

/** How the Catalog says an item is had: a card item's, or a taunt's. */
export function sourceOf(itemId: string): CosmeticSource | undefined {
	return catalogItem(itemId)?.source ?? tauntSourcesStore.get().get(itemId);
}

const noTaunts = () => NO_TAUNTS;

/** The Catalog's taunts, by item id; empty until the Catalog has answered. */
export function useTauntSources(): ReadonlyMap<string, CosmeticSource> {
	const sources = useSyncExternalStore(
		tauntSourcesStore.subscribe,
		tauntSourcesStore.get,
		noTaunts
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
