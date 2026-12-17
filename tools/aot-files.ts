// The Attack on Teufort files a Renown server gets besides aot.smx, as paths
// under the server's tf/ folder, with where each one is in the AOT checkout
// (tools/aot-source.ts): the same files the AOT release ships, with the side
// settings taken out of aot.cfg. Used by tools/plugin-test.ts (test runs) and
// tools/package-sourcemod.ps1 (server packages).
//
//   bun tools/aot-files.ts       prints the list as JSON

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import {
	AOT_DEFAULT_POOL_MISSION,
	AOT_POOL_MAPS,
} from "../packages/game-data/src/aot-map-pool";
import { aotRoot, repoRoot } from "./aot-source";

/**
 * AOT's side settings, in cfg/sourcemod/aot.cfg, that the Renown plugin sets
 * itself for each mission (renown/aot_side.inc, #177): every AOT mission has
 * a fixed side, Attack (all mercs on BLU) or Defend (all mercs on RED), set
 * before the map loads and kept for the whole mission. aot.cfg runs at every
 * map start, so it must not set them: it would put back its own side over
 * the mission's. Renown's aot.cfg leaves them out.
 */
export const AOT_RENOWN_SIDE_CVARS: readonly string[] = [
	"aot_mode",
	"aot_team_start",
	"aot_blu_role",
	"aot_team_vote",
];

/** AOT settings Renown sets in aot.cfg. */
export const AOT_SETTINGS: Readonly<Record<string, string>> = {
	// The mission of a map whose AOT map file lists none: the AOT map pool's
	// (#164). AOT's own default, Big Apple Barricade, sends gate bots and
	// support Scouts first, which stay in their spawn on most normal maps.
	aot_default_mission: AOT_DEFAULT_POOL_MISSION,
};

/** Where AOT reads a map's own file ([missions] lists what the map runs). */
const AOT_MAP_FILES = "addons/sourcemod/configs/aot/maps";

/**
 * The map file of a pool map that runs another mission than the default (it
 * passed its test run only with that one), for a map AOT has no file for.
 */
export function poolMapFile(mapId: string, mission: string): string {
	return `; Attack on Teufort: ${mapId}\n; Renown's AOT map pool (packages/game-data/src/aot-map-pool.ts)\n\n[missions]\nmission = ${mission}\n`;
}

const AOT_CONFIG = "cfg/sourcemod/aot.cfg";

/** One file: from (absolute, in the AOT checkout) to (relative to tf/). */
export interface AotFile {
	from: string;
	to: string;
}

/** The folders of the AOT checkout a server runs from. */
const RUNTIME_FOLDERS = [
	"addons/sourcemod/configs/aot",
	"cfg/sourcemod",
	"scripts/population",
];

/** AOT's source folder: aot.sp, aot/ and include/ (aot.inc, the API). */
export async function aotScripting(): Promise<string> {
	return join(await aotRoot(), "addons/sourcemod/scripting");
}

/** AOT's aot.cfg without the side settings Renown sets per mission, and
 * with Renown's AOT_SETTINGS; a setting AOT no longer has is an error, as
 * the plugin would set nothing. */
export function withAotSettings(config: string): string {
	let text = config;
	for (const name of AOT_RENOWN_SIDE_CVARS) {
		const line = new RegExp(`^${name} ".*"`, "m");
		if (!line.test(text)) {
			throw new Error(`AOT's ${AOT_CONFIG} has no ${name} line to take out`);
		}
		text = text.replace(
			line,
			`// ${name}: set by Renown for each mission (the mission's side, #177)`
		);
	}
	for (const [name, value] of Object.entries(AOT_SETTINGS)) {
		const line = new RegExp(`^${name} ".*"`, "m");
		if (!line.test(text)) {
			throw new Error(`AOT's ${AOT_CONFIG} has no ${name} line to set`);
		}
		text = text.replace(line, `${name} "${value}"`);
	}
	return text;
}

/** Renown's copy of aot.cfg, written beside the AOT checkout. */
async function renownAotConfig(root: string): Promise<string> {
	const path = join(repoRoot, ".vendor-cache/aot-settings/aot.cfg");
	await mkdir(dirname(path), { recursive: true });
	await writeFile(
		path,
		withAotSettings(await readFile(join(root, AOT_CONFIG), "utf8"))
	);
	return path;
}

/**
 * Renown's map files for the pool maps with their own mission, written beside
 * the AOT checkout. A map AOT already has a file for is an error: its
 * [missions] would need the mission added by hand.
 */
async function renownPoolMapFiles(
	aotFiles: ReadonlySet<string>
): Promise<AotFile[]> {
	const files: AotFile[] = [];
	for (const map of AOT_POOL_MAPS) {
		if (map.mission === AOT_DEFAULT_POOL_MISSION) {
			continue;
		}
		const to = `${AOT_MAP_FILES}/${map.mapId}.ini`;
		if (aotFiles.has(to)) {
			throw new Error(
				`AOT now has ${to}: list ${map.mission} in its [missions] instead of Renown's file`
			);
		}
		const from = join(repoRoot, ".vendor-cache/aot-settings", to);
		await mkdir(dirname(from), { recursive: true });
		await writeFile(from, poolMapFile(map.mapId, map.mission));
		files.push({ from, to });
	}
	return files;
}

/** What the server runs besides aot.smx: the configs, the autoexec config,
 * the missions and Renown's pool map files. */
export async function aotRuntimeFiles(): Promise<AotFile[]> {
	const root = await aotRoot();
	const folders = await Promise.all(
		RUNTIME_FOLDERS.map((folder) =>
			readdir(join(root, folder), { recursive: true, withFileTypes: true })
		)
	);
	const config = await renownAotConfig(root);
	const aot = folders
		.flat()
		.filter((entry) => entry.isFile())
		.map((entry) => {
			const from = join(entry.parentPath, entry.name);
			const to = from.slice(root.length + 1).replaceAll("\\", "/");
			return { from: to === AOT_CONFIG ? config : from, to };
		});
	const pool = await renownPoolMapFiles(new Set(aot.map((file) => file.to)));
	return [...aot, ...pool].sort((a, b) => a.to.localeCompare(b.to));
}

if (import.meta.main) {
	console.log(JSON.stringify(await aotRuntimeFiles()));
}
