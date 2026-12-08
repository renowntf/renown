// The models the converter could not turn into a GLB, left out of the
// catalog so the merc is never offered an item whose model is not served.
// The converter's report (tools/tf-loadout/pipeline.py and titan.tf's
// tools/tf-assets, whose set Renown serves, both write <out>/manifest.json)
// lists each as "model <path>": "<why>", such as the three _nohat models,
// which hold no mesh (they only hide the hat hair through their body
// groups). Same rule as titan.tf's tools/tf-assets catalog_models.py.

import { readFileSync } from "node:fs";

import type { Catalog, Entry } from "./catalog";
import { entryModels } from "./lists";

const FAILED_MODEL = "model ";

/** The model paths a converter report lists as failed. */
export function failedModels(reportPath: string): Set<string> {
	const report = JSON.parse(readFileSync(reportPath, "utf8")) as {
		failed?: Record<string, string>;
	};
	return new Set(
		Object.keys(report.failed ?? {})
			.filter((name) => name.startsWith(FAILED_MODEL))
			.map((name) => name.slice(FAILED_MODEL.length))
	);
}

/**
 * Takes the `missing` models out of one class's catalog, in place. A style
 * keeps its place with an empty model, which the stage reads as none (a
 * style without one would wear the item's own). A cosmetic left with no
 * model and no body group is removed; one that still sets body groups
 * stays (its body groups are what TF2 shows). Answers the definition
 * indexes changed and removed.
 */
export function dropModels(
	catalog: Catalog,
	missing: ReadonlySet<string>
): { changed: string[]; removed: string[] } {
	const changed: string[] = [];
	const removed: string[] = [];
	for (const [defindex, entry] of Object.entries(catalog)) {
		if (!entryModels(entry, true).some((model) => missing.has(model))) {
			continue;
		}
		dropFrom(entry, missing);
		if (
			entry.s === "cosmetic" &&
			entryModels(entry, true).length === 0 &&
			!entry.b
		) {
			delete catalog[defindex];
			removed.push(defindex);
		} else {
			changed.push(defindex);
		}
	}
	return { changed, removed };
}

function dropFrom(entry: Entry, missing: ReadonlySet<string>) {
	if (entry.m && missing.has(entry.m)) {
		entry.m = undefined;
	}
	if (entry.x && missing.has(entry.x)) {
		entry.x = undefined;
	}
	for (const style of Object.values(entry.st ?? {})) {
		if (style.m && missing.has(style.m)) {
			style.m = "";
		}
	}
}
