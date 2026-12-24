// The Attack on Teufort files a Renown server gets besides aot.smx, as paths
// under the server's tf/ folder, with where each one is in the AOT checkout
// (tools/aot-source.ts): the same files the AOT release ships, with the side
// settings taken out of aot.cfg and two missions repaired. Used by
// tools/plugin-test.ts (test runs) and tools/package-sourcemod.ps1 (server
// packages).
//
//   bun tools/aot-files.ts       prints the list as JSON

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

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

/** AOT's aot.cfg without the side settings Renown sets per mission; a
 * setting AOT no longer has is an error, as the plugin would set nothing. */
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
	return text;
}

/**
 * Waves AOT has repaired since the pinned commit (AttackOnTeufort/AOT#109):
 * two groups of robots waited for each other, so wave 5 of Cliffside Clashing
 * never ended and wave 6 of Endothermic Espionage ended after one robot. The
 * pin stays at 1.5.6 while AttackOnTeufort/AOT#94 is open, so Renown makes the
 * same change itself. Remove this with the pin that has the repair.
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

/** What the server runs besides aot.smx: the configs, the autoexec config and the missions. */
export async function aotRuntimeFiles(): Promise<AotFile[]> {
	const root = await aotRoot();
	const folders = await Promise.all(
		RUNTIME_FOLDERS.map((folder) =>
			readdir(join(root, folder), { recursive: true, withFileTypes: true })
		)
	);
	const copies = new Map([
		[AOT_CONFIG, await renownCopy(root, AOT_CONFIG, withAotSettings)],
	]);
	for (const file of AOT_MISSION_FIXES.keys()) {
		copies.set(
			file,
			await renownCopy(root, file, (text) => withMissionFix(file, text))
		);
	}
	return folders
		.flat()
		.filter((entry) => entry.isFile())
		.map((entry) => {
			const from = join(entry.parentPath, entry.name);
			const to = from.slice(root.length + 1).replaceAll("\\", "/");
			return { from: copies.get(to) ?? from, to };
		})
		.sort((a, b) => a.to.localeCompare(b.to));
}

if (import.meta.main) {
	console.log(JSON.stringify(await aotRuntimeFiles()));
}
