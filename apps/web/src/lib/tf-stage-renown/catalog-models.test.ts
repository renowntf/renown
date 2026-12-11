// Every shield, worn weapon and cosmetic a merc can equip has something the
// Loadout's 3D merc can draw: a model that /assets/renown/tf/models serves
// (the converter's list, tools/tf-loadout/out/models-all.txt, which titan.tf's
// conversion turns into GLBs), or body groups that change the class model.
// An item with neither would stand on the Loadout as a tile with nothing on
// the merc, as the shields and Sub Zero Suit did on 8 Dec.
//
// The full drawing of every pair (bonemerge, placing, the shield bone) is the
// worn matrix's (worn-matrix.test.ts), on the full served set when
// TF_FULL_ASSET_SET names it; then this test also checks each GLB is there.

import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { CatalogEntry } from "../tf-stage/catalog";
import { CLASS_IDS, catalogOf } from "./real-assets";
import { FULL_SET } from "./worn-set";

const LIST = join(
	import.meta.dir,
	"..",
	"..",
	"..",
	"..",
	"..",
	"tools",
	"tf-loadout",
	"out",
	"models-all.txt"
);
/** Stat of every GLB on the full set takes a while the first time. */
const FILES_TIMEOUT = 120_000;

const SERVED = new Set(
	readFileSync(LIST, "utf8").split(/\r?\n/).filter(Boolean)
);

/** An entry the merc wears rather than holds: a cosmetic, or a weapon worn
 * as a wearable (shields, boots, backpacks, the Spy's watches). */
function isWorn(entry: CatalogEntry): boolean {
	return entry.s === "cosmetic" || entry.w === 1;
}

/** Every model the entry can put on, its styles' too. */
function modelsOf(entry: CatalogEntry): string[] {
	const styles = Object.values(entry.st ?? {}).map((style) => style.m);
	return [entry.m, entry.x, ...styles].filter((m): m is string => Boolean(m));
}

/** The Spy's watches: TF2's schema gives them only a first-person model
 * (v_watch_spy); the watch on his wrist is the class model's own. */
function isSpyWatch(cls: string, entry: CatalogEntry): boolean {
	return cls === "spy" && entry.s === "pda2";
}

describe("every wearable item in the catalog can be drawn", () => {
	for (const cls of CLASS_IDS) {
		test(
			`${cls}: each worn item has a served model or body groups`,
			() => {
				const items = Object.entries(catalogOf(cls).items).filter(([, entry]) =>
					isWorn(entry)
				);
				expect(items.length).toBeGreaterThan(1000);
				const nothing: string[] = [];
				const unserved: string[] = [];
				const absent: string[] = [];
				for (const [defindex, entry] of items) {
					const models = modelsOf(entry);
					const groups = Object.keys(entry.b ?? {}).length;
					if (models.length === 0 && groups === 0 && !isSpyWatch(cls, entry)) {
						nothing.push(`${defindex} ${entry.n}`);
					}
					for (const model of models) {
						if (!SERVED.has(model)) {
							unserved.push(`${defindex} ${entry.n}: ${model}`);
						} else if (
							FULL_SET &&
							!existsSync(join(FULL_SET, "models", `${model}.glb`))
						) {
							absent.push(`${defindex} ${entry.n}: ${model}`);
						}
					}
				}
				expect({ cls, nothing }).toEqual({ cls, nothing: [] });
				expect({ cls, unserved }).toEqual({ cls, unserved: [] });
				expect({ cls, absent }).toEqual({ cls, absent: [] });
			},
			FILES_TIMEOUT
		);
	}

	test("the shields and cosmetics players reported have their models", () => {
		const reported: [string, number][] = [
			["demoman", 131], // The Chargin' Targe
			["demoman", 406], // The Splendid Screen
			["demoman", 1099], // The Tide Turner
			["demoman", 1144], // Festive Targe
			["demoman", 830], // The Bearded Bombardier
			["demoman", 30_305], // The Sub Zero Suit
			["pyro", 30_305],
		];
		for (const [cls, defindex] of reported) {
			const entry = catalogOf(cls).items[defindex];
			expect(entry && isWorn(entry)).toBe(true);
			expect(entry ? modelsOf(entry).every((m) => SERVED.has(m)) : false).toBe(
				true
			);
		}
	});
});
