// How the cosmetics mock (dev-mock-cosmetics.ts) prices and names its items.
// Money rule: metal only (in Scrap: 3 Scrap = 1 Reclaimed, 9 = 1 Refined),
// never dollars, and nothing here changes combat.

import { COSMETIC_CATALOG } from "../packages/game-data/src/index";

/** Where the backpack icons live (hats/, paints/, noisemakers/). */
export const ICONS = "/assets/renown/cosmetics";
export const RECLAIMED = 3;
export const REFINED = 9;

/** An item name as it appears in ids and icon file names. */
export function kebab(name: string): string {
	return name
		.toLowerCase()
		.replace(/['’.]/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

/** Sold for this much metal, in Scrap. */
export const metal = (scrap: number) => ({ kind: "metal" as const, scrap });
/** Never sold: earned in play this way. */
export const earned = (how: string) => ({ how, kind: "earned" as const });
/** Every merc has it. */
export const free = { kind: "free" as const };

/**
 * The blurb and the way to earn an item the shared catalog has (game-data),
 * by its id, so the mock names it as the site does.
 */
export function catalogWords(id: string): { blurb: string; how: string } {
	const item = COSMETIC_CATALOG.find((entry) => entry.id === id);
	if (item?.source.kind !== "earned") {
		throw new Error(
			`The cosmetics mock reads ${id}, an earned item game-data no longer has`
		);
	}
	return { blurb: item.blurb, how: item.source.how };
}
