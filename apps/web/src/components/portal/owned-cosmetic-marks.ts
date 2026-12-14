"use client";

// The cosmetics the merc owns, told to the "!" marks (shell/new-marks.ts)
// once the Catalog and their backpack have both answered, so a hat that
// came since they last looked wears a "!" in the Loadout, on its shelf and
// on its own cell. The Loadout, the Store and the Collector's Book each load
// both answers already; this only reads them.

import type { CosmeticItem } from "../cosmetics/types";
import { useCosmeticCatalog, useMyCosmetics } from "../cosmetics/use-cosmetics";
import { usePublishScope } from "../shell/new-marks";
import { cosmeticThing } from "./new-things";

/** The owned items the Catalog lists, as new things. */
export function ownedCosmeticThings(
	catalog: readonly CosmeticItem[],
	owned: readonly string[]
): string[] {
	const mine = new Set(owned);
	return catalog
		.filter((item) => mine.has(item.id))
		.map((item) => cosmeticThing(item.id));
}

export function usePublishOwnedCosmetics(authenticated: boolean) {
	const catalog = useCosmeticCatalog();
	const { answer: mine } = useMyCosmetics(authenticated);
	usePublishScope(
		"cosmetics",
		authenticated && catalog.status === "ready" && mine.status === "ready"
			? ownedCosmeticThings(catalog.data, mine.data.owned)
			: null
	);
}
