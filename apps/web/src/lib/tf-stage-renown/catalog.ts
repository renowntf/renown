// Renown's side of titan.tf's stage (lib/tf-stage, vendored from hype): where
// Renown serves the TF2 assets, and the step from a Renown TF2 loadout (the
// items the plugin and the Steam backpack report) to what the stage puts on.
// The dressing and posing themselves are the stage's own, never changed here.

import type { TfClassLoadout, TfWornItem } from "@renown/game-data";

import { fetchJsonOnce, iconUrl } from "../tf-stage/assets";
import {
	type CatalogEntry,
	type ClassCatalog,
	entryFor,
	fetchCatalog,
	type Outfit,
	outfitFor,
} from "../tf-stage/catalog";
import type { Stances } from "../tf-stage/stance";

export type { CatalogEntry, ClassCatalog } from "../tf-stage/catalog";

/** Renown's TF2 assets: catalogs, item models and icons (tools/tf-items.ts
 * and tools/tf-loadout write them). */
export const TF_ASSET_URL = "/assets/renown/tf";

/** The class's item catalog, fetched once a page. */
export function tfCatalog(classId: string): Promise<ClassCatalog> {
	return fetchCatalog(TF_ASSET_URL, classId);
}

/** The class's TF2 stand poses by weapon slot. Renown keeps them beside the
 * class models rather than under TF_ASSET_URL. */
export function tfStances(classId: string): Promise<Stances> {
	return fetchJsonOnce<Stances>(`/assets/renown/stances/${classId}.json`);
}

export function tfIconUrl(icon: string | undefined): string | undefined {
	return icon ? iconUrl(TF_ASSET_URL, icon) : undefined;
}

/** The worn item's catalog entry, with its style laid over. */
export function wornEntry(
	catalog: ClassCatalog,
	item: TfWornItem
): CatalogEntry | undefined {
	return entryFor(catalog, item);
}

/**
 * What the merc wears for a Renown loadout, holding the weapon of `hold`
 * when that slot's weapon is one he can hold (else the stage's own pick:
 * the primary, or the first weapon held rather than worn). `paintless`
 * leaves every item unpainted, for a merc drawn as a flat shadow.
 */
export function mercOutfit(
	catalog: ClassCatalog,
	loadout: TfClassLoadout,
	{ hold, paintless = false }: { hold?: string; paintless?: boolean } = {}
): Outfit {
	const picks = loadout.map(({ defindex, paint, style }) => ({
		defindex,
		...(paintless || paint === undefined ? {} : { paint }),
		...(style === undefined ? {} : { style }),
	}));
	return outfitFor(catalog, picks, hold);
}

/** Whether the merc can hold the weapon of this loadout slot. */
export function canHold(
	catalog: ClassCatalog,
	loadout: TfClassLoadout,
	slot: string
): boolean {
	return mercOutfit(catalog, loadout, { hold: slot }).held === slot;
}
