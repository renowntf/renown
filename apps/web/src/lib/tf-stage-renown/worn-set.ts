// Renown's catalogs, class models, stand poses and item models as titan.tf's
// worn check reads them (lib/tf-stage/worn-matrix's WornSet). The item
// models are the GLBs in the repo (public/assets/renown/tf/models), or, when
// TF_FULL_ASSET_SET names the folder of the full served set (the set
// Renown serves, as tools/tf-assets in titan.tf writes it: on the asset PC
// E:\party-tf\assets), its models/ folder: then every pair is checked and a
// model the set lacks is a fault.
//
// Node only: the worn check test reads files.

import { statSync } from "node:fs";
import { join } from "node:path";

import type { ClassCatalog } from "../tf-stage/catalog";
import type { WornSet } from "../tf-stage/worn-matrix";
import { loadGlbFile } from "./grip";
import { CLASS_IDS, catalogOf, RENOWN_ASSETS, stancesOf } from "./real-assets";

/** The environment variable naming the full served set's folder. */
export const FULL_SET_ENV = "TF_FULL_ASSET_SET";

/** The full served set's folder, or null to check the repo's own GLBs. */
export const FULL_SET = process.env[FULL_SET_ENV] || null;

/** Whether a file is there: stat, never open. */
function isFile(path: string): boolean {
	return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
}

/** Renown's set, item models from `models` (a folder of <model>.glb). */
export function renownSet(models: string): WornSet {
	const catalogs = new Map<string, ClassCatalog>();
	return {
		catalog(cls) {
			let catalog = catalogs.get(cls);
			if (!catalog) {
				catalog = catalogOf(cls);
				catalogs.set(cls, catalog);
			}
			return catalog;
		},
		classes: CLASS_IDS,
		classModel: (cls) => loadGlbFile(join(RENOWN_ASSETS.classes, `${cls}.glb`)),
		has: (model) => isFile(join(models, `${model}.glb`)),
		model: (model) => loadGlbFile(join(models, `${model}.glb`)),
		stances: (cls) => stancesOf(cls),
	};
}

/** The item models folder the check runs on: the full set's, else the
 * repo's. */
export const WORN_MODELS = FULL_SET
	? join(FULL_SET, "models")
	: RENOWN_ASSETS.models;
