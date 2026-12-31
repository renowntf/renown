// The check command: compares the catalog with Steam and with the installed
// population files.

import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
	WORKSHOP_CATALOG_FILES,
	WORKSHOP_CATALOG_MAPS,
} from "../../packages/game-data/src/workshop-catalog";
import { workshopMissionFile } from "../../packages/game-data/src/workshop-files";
import { importedWorkshopMissions } from "../../packages/game-data/src/workshop-sources";
import { POPULATION_DIR, type SteamItem } from "./config";
import { sha256, steamItems } from "./steam";

export async function runCheck(): Promise<void> {
	const items = new Map(
		(await steamItems(WORKSHOP_CATALOG_MAPS.map((map) => map.workshopId))).map(
			(item): [string, SteamItem] => [item.publishedfileid, item]
		)
	);
	let problems = 0;
	for (const map of WORKSHOP_CATALOG_MAPS) {
		const item = items.get(map.workshopId);
		if (!item || item.result !== 1) {
			problems++;
			console.log(
				`GONE     ${map.label}: Steam no longer lists item ${map.workshopId}`
			);
			continue;
		}
		const updatedAt = new Date((item.time_updated ?? 0) * 1000).toISOString();
		if (updatedAt !== map.updatedAt) {
			problems++;
			console.log(
				`UPDATED  ${map.label}: the Workshop file changed on ${updatedAt.slice(0, 10)}. Run import again; the map file name or the missions may have changed.`
			);
		}
	}
	const installed = new Set(
		existsSync(POPULATION_DIR) ? await readdir(POPULATION_DIR) : []
	);
	for (const name of WORKSHOP_CATALOG_FILES) {
		if (!installed.has(`${name}.pop`)) {
			problems++;
			console.log(
				`MISSING  ${name}.pop is in the catalog but not in game/tf/scripts/population`
			);
		}
	}
	const missions = importedWorkshopMissions();
	for (const mission of missions) {
		const file = `${workshopMissionFile(mission)}.pop`;
		if (!installed.has(file)) {
			continue;
		}
		const hash = sha256(await readFile(join(POPULATION_DIR, file)));
		if (hash !== mission.sha256) {
			problems++;
			console.log(
				`CHANGED  ${file} is not the file the catalog was built from`
			);
		}
	}
	console.log(
		problems === 0
			? `All ${WORKSHOP_CATALOG_MAPS.length} maps and ${missions.length} missions match.`
			: `${problems} problems.`
	);
	if (problems > 0) {
		process.exitCode = 1;
	}
}
