// The Attack on Teufort files a Renown server gets besides aot.smx, as paths
// under the server's tf/ folder, with where each one is in the AOT checkout
// (tools/aot-source.ts): the same files the AOT release ships, with the side
// settings taken out of aot.cfg and two missions repaired. Used by
// tools/plugin-test.ts (test runs) and tools/package-sourcemod.ps1 (server
// packages).
//
//   bun tools/aot-files.ts       prints the list as JSON

import { createHash } from "node:crypto";
import { type Dirent, existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import {
	AOT_DEFAULT_POOL_MISSION,
	AOT_POOL_MAPS,
} from "../packages/game-data/src/aot-map-pool";
import { AOT_ROUTES } from "../packages/game-data/src/aot-routes";
import { isSmissmasMap } from "../packages/game-data/src/smissmas-maps";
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

/** The maps a server plays as Attack on Teufort (server_pool.inc
 * RENOWN_AOT_MAP_FILE), one a line. */
const AOT_SERVER_MAP_FILE = "addons/sourcemod/configs/aot/renown_maps.txt";

/**
 * Those maps: the ones with an AOT mission of their own and the whole AOT map
 * pool (#164). Not the Smissmas maps: this list has no dates. In a fixed
 * mixed order, so one game type does not come 30 times in a row.
 */
export function aotServerMaps(): string[] {
	const order = (mapId: string) =>
		createHash("sha256").update(mapId).digest("hex");
	const maps = new Set(
		[...AOT_ROUTES, ...AOT_POOL_MAPS].map((entry) => entry.mapId)
	);
	return [...maps]
		.filter((mapId) => !isSmissmasMap(mapId))
		.sort((a, b) => order(a).localeCompare(order(b)));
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

/** Folders AOT has shipped since 1.5.16: what aot.smx looks up in TF2
 * (gamedata) and its chat texts in 15 languages. An older checkout has none. */
const NEWER_RUNTIME_FOLDERS = [
	"addons/sourcemod/gamedata",
	"addons/sourcemod/translations",
];

/** Every file in the folders a server runs from, in the AOT checkout root. */
export async function runtimeEntries(root: string): Promise<Dirent[]> {
	const list = (folder: string) =>
		readdir(join(root, folder), { recursive: true, withFileTypes: true });
	const folders = await Promise.all([
		...RUNTIME_FOLDERS.map(list),
		...NEWER_RUNTIME_FOLDERS.map((folder) =>
			existsSync(join(root, folder)) ? list(folder) : []
		),
	]);
	return folders.flat().filter((entry) => entry.isFile());
}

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

/**
 * Waves AOT has repaired since the pinned commit (AttackOnTeufort/AOT#109):
 * two groups of robots waited for each other, so wave 5 of Cliffside Clashing
 * never ended and wave 6 of Endothermic Espionage ended after one robot. AOT
 * 1.5.16 has the same repair, so this changes nothing there: remove it once
 * that pin is live.
 */
const AOT_MISSION_FIXES: ReadonlyMap<string, readonly [RegExp, string]> =
	new Map([
		[
			"scripts/population/int_cliffside_clashing.pop",
			[/Name\s+w5_tanks(?=\s+WaitForAllSpawned\s+w5_giant2\b)/, "$&2"],
		],
		[
			"scripts/population/adv_endothermic_espionage.pop",
			[/(Name\s+Wave6b\s+WaitForAllDead\s+Wave6)c\b/, "$1a"],
		],
	]);

/** A mission file with its repair; as it is when AOT has made it already. */
export function withMissionFix(to: string, text: string): string {
	const fix = AOT_MISSION_FIXES.get(to);
	return fix ? text.replace(...fix) : text;
}

/** Renown's copy of an AOT file, written beside the AOT checkout. */
async function renownCopy(
	root: string,
	file: string,
	change: (text: string) => string
): Promise<string> {
	const path = join(repoRoot, ".vendor-cache/aot-settings", basename(file));
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, change(await readFile(join(root, file), "utf8")));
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

/** The list of a server's AOT maps, written beside the AOT checkout. */
async function renownServerMapFile(): Promise<AotFile> {
	const from = join(
		repoRoot,
		".vendor-cache/aot-settings",
		AOT_SERVER_MAP_FILE
	);
	await mkdir(dirname(from), { recursive: true });
	await writeFile(
		from,
		`// The maps this server plays as Attack on Teufort (tools/aot-files.ts)\n${aotServerMaps().join("\n")}\n`
	);
	return { from, to: AOT_SERVER_MAP_FILE };
}

/** What the server runs besides aot.smx: the configs, gamedata, chat texts,
 * the autoexec config, the missions, Renown's pool map files and its list of
 * AOT maps. */
export async function aotRuntimeFiles(): Promise<AotFile[]> {
	const root = await aotRoot();
	const copies = new Map([
		[AOT_CONFIG, await renownCopy(root, AOT_CONFIG, withAotSettings)],
	]);
	for (const file of AOT_MISSION_FIXES.keys()) {
		copies.set(
			file,
			await renownCopy(root, file, (text) => withMissionFix(file, text))
		);
	}
	const entries = await runtimeEntries(root);
	const aot = entries.map((entry) => {
		const from = join(entry.parentPath, entry.name);
		const to = from.slice(root.length + 1).replaceAll("\\", "/");
		return { from: copies.get(to) ?? from, to };
	});
	const pool = await renownPoolMapFiles(new Set(aot.map((file) => file.to)));
	return [...aot, ...pool, await renownServerMapFile()].sort((a, b) => a.to.localeCompare(b.to));
}

if (import.meta.main) {
	console.log(JSON.stringify(await aotRuntimeFiles()));
}
