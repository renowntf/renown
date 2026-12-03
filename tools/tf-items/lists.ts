// The model and icon lists tools/tf-loadout/pipeline.py converts into GLB
// and WebP: one path per line, in tools/tf-loadout/out/.

import { writeFileSync } from "node:fs";
import { join } from "node:path";

import type { Catalog, Entry } from "./catalog";

/** Writes one path per line; sorted unless the order is a ranking. */
export function writeList(
	dir: string,
	file: string,
	paths: Iterable<string>,
	sorted = true
): void {
	const lines = [...paths];
	writeFileSync(
		join(dir, file),
		`${(sorted ? lines.sort() : lines).join("\n")}\n`
	);
}

/** The models an entry needs: its own and its extra, and with `styles` the
 * models its styles change to. */
export function entryModels(entry: Entry, styles = false): string[] {
	const keys = [entry.m, entry.x];
	if (styles) {
		keys.push(...Object.values(entry.st ?? {}).map((style) => style.m));
	}
	return keys.filter((key): key is string => Boolean(key));
}

/** Every weapon of every class: each distinct model once (reskins, festives
 * and war paints share theirs), with the extra and style models, and every
 * icon. Writes models-weapons.txt and icons-weapons.txt. */
export function writeWeaponLists(
	dir: string,
	catalogs: Iterable<Catalog>
): void {
	const models = new Set<string>();
	const icons = new Set<string>();
	for (const entries of catalogs) {
		for (const entry of Object.values(entries)) {
			if (entry.s === "cosmetic") {
				continue;
			}
			for (const key of entryModels(entry, true)) {
				models.add(key);
			}
			if (entry.i) {
				icons.add(entry.i);
			}
		}
	}
	writeList(dir, "models-weapons.txt", models);
	writeList(dir, "icons-weapons.txt", icons);
	console.log(`weapons: ${models.size} models, ${icons.size} icons`);
}
