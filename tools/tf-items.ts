// Builds the TF2 item catalog the 3D merc reads: every weapon and cosmetic a
// class can equip, by its definition index (the number Steam and the game
// use), with its name, slot, model, backpack icon and the body groups it
// hides. One small file per class, so a loadout screen loads one class.
//
//   bun tools/tf-items.ts <tf folder> [--starter tools/tf-loadout/starter-items.txt]
//                         [--common <cosmetic model budget>]
//                         [--report <converter manifest.json>]...
//
// <tf folder> is a TF2 install's tf/ (scripts/items/items_game.txt and
// resource/tf_english.txt). Writes:
//
//   apps/web/public/assets/renown/tf/items-<class>.json   the catalog
//   apps/web/public/assets/renown/tf/effects.json         unusual effect names
//   tools/tf-loadout/out/models-all.txt, icons-all.txt    what the converter
//   tools/tf-loadout/out/models-starter.txt, ...          (tf-loadout/pipeline.py)
//   tools/tf-loadout/out/models-weapons.txt, ...          turns into GLB and WebP
//   tools/tf-loadout/out/models-common.txt, ...
//
// --report names a converter report (the manifest.json tools/tf-loadout
// and titan.tf's tools/tf-assets write beside the served models); the
// models it lists as failed are left out of the catalogs (served.ts), so
// no class is offered a model that is not served. Renown serves titan.tf's
// set, so pass its manifest.json.
//
// Names and paths come from Valve's files; nothing here is made up. The
// steps live in tools/tf-items/: catalog.ts, lists.ts, common.ts,
// starter.ts, served.ts.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { STOCK_ITEMS, TF_CLASSES } from "./tf-schema/classes";
import { readTfSchema } from "./tf-schema/schema";
import { buildCatalogs, type Catalog } from "./tf-items/catalog";
import { writeCommonLists } from "./tf-items/common";
import { writeList, writeWeaponLists } from "./tf-items/lists";
import { dropModels, failedModels } from "./tf-items/served";
import { writeStarterLists } from "./tf-items/starter";

const [tfDir, ...flags] = process.argv.slice(2);
if (!tfDir) {
	console.error("usage: bun tools/tf-items.ts <tf folder> [--starter <file>]");
	process.exit(1);
}
const starterFlag = flags.indexOf("--starter");
const starterPath = starterFlag >= 0 ? flags[starterFlag + 1] : undefined;
const commonFlag = flags.indexOf("--common");
const reports = flags.flatMap((flag, index) =>
	flag === "--report" && flags[index + 1] ? [flags[index + 1] as string] : []
);

const repo = join(import.meta.dir, "..");
const webOut = join(repo, "apps/web/public/assets/renown/tf");
const listOut = join(repo, "tools/tf-loadout/out");

const schema = readTfSchema(tfDir);
const catalogs = buildCatalogs(schema);
const failed = new Set(reports.flatMap((report) => [...failedModels(report)]));
for (const [classId, entries] of catalogs.byClass) {
	const { changed, removed } = dropModels(entries, failed);
	if (changed.length > 0 || removed.length > 0) {
		console.log(
			`${classId}: failed models left out of ${changed.join(", ") || "none"}; removed ${removed.join(", ") || "none"}`
		);
	}
}
const perClass = [...catalogs.byClass.values()];

mkdirSync(webOut, { recursive: true });
mkdirSync(listOut, { recursive: true });

for (const [classId] of TF_CLASSES) {
	const entries = catalogs.byClass.get(classId) as Catalog;
	writeFileSync(
		join(webOut, `items-${classId}.json`),
		JSON.stringify({
			class: classId,
			items: entries,
			stock: STOCK_ITEMS[classId],
			v: 1,
		})
	);
	console.log(`${classId}: ${Object.keys(entries).length} items`);
}

// Unusual effects: the id Steam gives, and TF2's name for it.
const effects: Record<string, string> = {};
for (const [token, value] of Object.entries(schema.tokens)) {
	const match = /^attrib_particle(\d+)$/.exec(token);
	if (match && typeof value === "string") {
		effects[match[1] as string] = value;
	}
}
writeFileSync(join(webOut, "effects.json"), JSON.stringify(effects));

writeList(listOut, "models-all.txt", catalogs.allModels);
writeList(listOut, "icons-all.txt", catalogs.allIcons);
writeWeaponLists(listOut, perClass);
if (commonFlag >= 0) {
	const budget = Number(flags[commonFlag + 1] ?? 1000);
	writeCommonLists(listOut, schema, perClass, budget);
}
console.log(
	`${catalogs.kept} items, ${catalogs.allModels.size} models, ${catalogs.allIcons.size} icons, ${Object.keys(effects).length} unusual effects`
);
if (starterPath) {
	writeStarterLists(listOut, starterPath, catalogs);
}
