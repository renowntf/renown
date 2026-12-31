// Writes the catalog: packages/game-data/src/workshop-catalog.ts and its data
// files in packages/game-data/src/workshop-catalog/, the missions' sources beside
// them (workshop-catalog-sources.ts), and the game servers' list of which file
// each mission is in, configs/renown_mission_files.cfg.

import { spawnSync } from "node:child_process";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { WorkshopMapDefinition } from "../../packages/game-data/src/workshop";
import { missionFilesConfig } from "../../packages/game-data/src/workshop-files";
import type { ImportedWorkshopMission } from "../../packages/game-data/src/workshop-sources";
import {
	CATALOG_DIR,
	CATALOG_FILE,
	CATALOG_SOURCES_FILE,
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

/** What only this tool reads of a mission, apart from what the site carries. */
function split({
	bytes,
	downloadUrl,
	licence,
	sha256,
	...mission
}: ImportedWorkshopMission) {
	const { popfile } = mission;
	return {
		mission,
		source: { bytes, downloadUrl, licence, popfile, sha256 },
	};
}

/**
 * The catalog's files by path: workshop-catalog.ts, which combines the data
 * files, workshop-catalog-sources.ts, which does the same for the missions'
 * sources, and the maps, missions and sources in workshop-catalog/.
 */
export function catalogSources(
	maps: readonly WorkshopMapDefinition[],
	missions: readonly ImportedWorkshopMission[],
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
	const sourceNames: string[] = [];
	for (let start = 0; start < missions.length; start += MISSIONS_PER_FILE) {
		const page = missions.slice(start, start + MISSIONS_PER_FILE).map(split);
		const number = names.length + 1;
		const name = `WORKSHOP_CATALOG_MISSIONS_${number}`;
		const sourceName = `WORKSHOP_CATALOG_SOURCES_${number}`;
		const range = `${start + 1} to ${start + page.length} of ${missions.length} in population file order:
// ${page[0]?.mission.popfile} to ${page.at(-1)?.mission.popfile}.`;
		names.push(name);
		sourceNames.push(sourceName);
		sources.set(
			join(CATALOG_DIR, `missions-${number}.ts`),
			`${CATALOG_HEADER}
// Missions ${range}

import type { WorkshopMissionDefinition } from "../workshop";

export const ${name}: readonly WorkshopMissionDefinition[] =
	${literal(
		page.map((entry) => entry.mission),
		"\t"
	)};
`
		);
		sources.set(
			join(CATALOG_DIR, `sources-${number}.ts`),
			`${CATALOG_HEADER}
// The files of missions ${range}

import type { WorkshopMissionSource } from "../workshop-sources";

export const ${sourceName}: readonly WorkshopMissionSource[] = ${literal(
				page.map((entry) => entry.source),
				""
			)};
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
	sources.set(
		CATALOG_SOURCES_FILE,
		`${CATALOG_HEADER}
${sourceNames.map((name, index) => `import { ${name} } from "./workshop-catalog/sources-${index + 1}";\n`).join("")}import type { WorkshopMissionSource } from "./workshop-sources";

/** The file of every mission in WORKSHOP_CATALOG_MISSIONS, in its order. */
export const WORKSHOP_CATALOG_SOURCES: readonly WorkshopMissionSource[] = [
${sourceNames.map((name) => `\t...${name},\n`).join("")}];
`
	);
	return sources;
}

/** Writes the catalog files and removes mission files the catalog no longer has. */
export async function writeCatalog(
	maps: readonly WorkshopMapDefinition[],
	missions: readonly ImportedWorkshopMission[],
	files: readonly string[]
): Promise<void> {
	const sources = catalogSources(maps, missions, files);
	await mkdir(CATALOG_DIR, { recursive: true });
	for (const name of await readdir(CATALOG_DIR)) {
		const path = join(CATALOG_DIR, name);
		if (/^(missions|sources)-\d+\.ts$/.test(name) && !sources.has(path)) {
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
