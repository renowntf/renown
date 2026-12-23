// Writes the catalog: packages/game-data/src/workshop-catalog.ts and its data
// files in packages/game-data/src/workshop-catalog/, and the game servers' list
// of which file each mission is in, configs/renown_mission_files.cfg.

import { spawnSync } from "node:child_process";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type {
	WorkshopMapDefinition,
	WorkshopMissionDefinition,
} from "../../packages/game-data/src/workshop";
import { missionFilesConfig } from "../../packages/game-data/src/workshop-files";
import {
	CATALOG_DIR,
	CATALOG_FILE,
	MISSION_FILES_CONFIG,
	ROOT,
} from "./config";

export function literal(value: unknown, indent: string): string {
	if (Array.isArray(value)) {
		if (value.length === 0) {
			return "[]";
		}
		const inner = `${indent}\t`;
		return `[\n${value.map((entry) => `${inner}${literal(entry, inner)},\n`).join("")}${indent}]`;
	}
	if (value && typeof value === "object") {
		const inner = `${indent}\t`;
		const lines = Object.entries(value)
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([key, entry]) => `${inner}${key}: ${literal(entry, inner)},\n`);
		return `{\n${lines.join("")}${indent}}`;
	}
	return JSON.stringify(value);
}

/** Missions per data file in workshop-catalog/, which keeps each file short. */
const MISSIONS_PER_FILE = 20;

const CATALOG_HEADER = `// Written by tools/workshop-import.ts from tools/workshop-sources.json.
// Do not edit by hand: change the sources file and run the tool.
`;

/**
 * The catalog's files by path: workshop-catalog.ts, which combines the data
 * files, and the maps and missions in workshop-catalog/.
 */
export function catalogSources(
	maps: readonly WorkshopMapDefinition[],
	missions: readonly WorkshopMissionDefinition[],
	files: readonly string[]
): Map<string, string> {
	const sources = new Map<string, string>();
	sources.set(
		join(CATALOG_DIR, "maps.ts"),
		`${CATALOG_HEADER}
import type { WorkshopMapDefinition } from "../workshop";

export const WORKSHOP_CATALOG_MAPS: readonly WorkshopMapDefinition[] = ${literal(maps, "")};
`
	);
	const names: string[] = [];
	for (let start = 0; start < missions.length; start += MISSIONS_PER_FILE) {
		const page = missions.slice(start, start + MISSIONS_PER_FILE);
		const number = names.length + 1;
		const name = `WORKSHOP_CATALOG_MISSIONS_${number}`;
		names.push(name);
		sources.set(
			join(CATALOG_DIR, `missions-${number}.ts`),
			`${CATALOG_HEADER}
// Missions ${start + 1} to ${start + page.length} of ${missions.length} in population file order:
// ${page[0]?.popfile} to ${page.at(-1)?.popfile}.

import type { WorkshopMissionDefinition } from "../workshop";

export const ${name}: readonly WorkshopMissionDefinition[] =
	${literal(page, "\t")};
`
		);
	}
	sources.set(
		CATALOG_FILE,
		`${CATALOG_HEADER}
import type { WorkshopMissionDefinition } from "./workshop";
${names.map((name, index) => `import { ${name} } from "./workshop-catalog/missions-${index + 1}";\n`).join("")}
export { WORKSHOP_CATALOG_MAPS } from "./workshop-catalog/maps";

/** Every mission in population file order, from the data files in workshop-catalog/. */
export const WORKSHOP_CATALOG_MISSIONS: readonly WorkshopMissionDefinition[] = [
${names.map((name) => `\t...${name},\n`).join("")}];

/**
 * Every population file the tool put in game/tf/scripts/population, without
 * ".pop": the missions and the template files they build on.
 */
export const WORKSHOP_CATALOG_FILES: readonly string[] = ${literal(files, "")};
`
	);
	return sources;
}

/** Writes the catalog files and removes mission files the catalog no longer has. */
export async function writeCatalog(
	maps: readonly WorkshopMapDefinition[],
	missions: readonly WorkshopMissionDefinition[],
	files: readonly string[]
): Promise<void> {
	const sources = catalogSources(maps, missions, files);
	await mkdir(CATALOG_DIR, { recursive: true });
	for (const name of await readdir(CATALOG_DIR)) {
		const path = join(CATALOG_DIR, name);
		if (/^missions-\d+\.ts$/.test(name) && !sources.has(path)) {
			await rm(path, { force: true });
		}
	}
	for (const [path, source] of sources) {
		await writeFile(path, source);
	}
	await writeFile(MISSION_FILES_CONFIG, missionFilesConfig(missions));
	spawnSync(
		join(ROOT, "node_modules", ".bin", "biome"),
		["format", "--write", ...sources.keys()],
		{ shell: true, stdio: "ignore" }
	);
}
