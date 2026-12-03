// The import command: imports every map of the sources and writes the
// population files, the map pictures and the catalog.

import { mkdir, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { WORKSHOP_CATALOG_FILES } from "../../packages/game-data/src/workshop-catalog";
import { writeCatalog } from "./catalog";
import {
	IMAGE_DIR,
	type Options,
	POPULATION_DIR,
	readSources,
	SAFE_NAME,
	type SteamItem,
} from "./config";
import { type ImportedMap, importMap } from "./import-map";
import { sha256, steamItems } from "./steam";

export async function runImport(options: Options): Promise<void> {
	const sources = await readSources();
	const items = new Map(
		(await steamItems(sources.maps.map((map) => map.workshopId))).map(
			(item): [string, SteamItem] => [item.publishedfileid, item]
		)
	);
	const imported: ImportedMap[] = [];
	const failures: string[] = [];
	const owners = new Map<string, string>();
	for (const source of sources.maps) {
		const item = items.get(source.workshopId);
		const title = item?.title ?? source.workshopId;
		try {
			if (!item || item.result !== 1) {
				throw new Error("Steam does not list this Workshop item");
			}
			const result = await importMap(source, item, options);
			// Two maps may ship a support file under one name. They can share
			// it only when it is the same file.
			for (const [name, bytes] of result.files) {
				const hash = sha256(bytes);
				const owner = owners.get(name);
				if (owner && owner !== hash) {
					throw new Error(
						`${name}.pop differs from the file of the same name another map already installed`
					);
				}
			}
			for (const [name, bytes] of result.files) {
				owners.set(name, sha256(bytes));
			}
			imported.push(result);
			console.log(
				`ok    ${title}: ${result.map.id}, ${result.missions.length} missions, ${result.files.size} files`
			);
			for (const note of result.notes) {
				console.log(`      note: ${note}`);
			}
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			failures.push(`${title} (${source.workshopId}): ${reason}`);
			console.log(`FAIL  ${title}: ${reason}`);
		}
	}

	const maps = imported
		.map((entry) => entry.map)
		.sort((a, b) => a.id.localeCompare(b.id));
	const missions = imported
		.flatMap((entry) => entry.missions)
		.sort((a, b) => a.popfile.localeCompare(b.popfile));
	console.log(
		`\n${maps.length} maps, ${missions.length} missions, ${failures.length} failed`
	);
	if (options.dryRun) {
		console.log("Dry run: nothing written.");
		return;
	}
	await mkdir(POPULATION_DIR, { recursive: true });
	await mkdir(IMAGE_DIR, { recursive: true });
	const files = [...owners.keys()].sort((a, b) => a.localeCompare(b));
	// A file the last import installed and this one no longer has is removed,
	// so a map that leaves the sources leaves the game servers too.
	for (const name of WORKSHOP_CATALOG_FILES) {
		if (!owners.has(name) && SAFE_NAME.test(name)) {
			await rm(join(POPULATION_DIR, `${name}.pop`), { force: true });
		}
	}
	for (const entry of imported) {
		for (const [name, bytes] of entry.files) {
			await writeFile(join(POPULATION_DIR, `${name}.pop`), bytes);
		}
		if (entry.image && entry.map.image) {
			await writeFile(join(IMAGE_DIR, basename(entry.map.image)), entry.image);
		}
	}
	await writeCatalog(maps, missions, files);
	if (failures.length > 0) {
		process.exitCode = 1;
	}
}
