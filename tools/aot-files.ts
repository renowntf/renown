// The Attack on Teufort files a Renown server gets besides aot.smx, as paths
// under the server's tf/ folder, with where each one is in the AOT checkout
// (tools/aot-source.ts): the same files the AOT release ships, with Renown's
// AOT_SETTINGS in aot.cfg. Used by tools/plugin-test.ts (test runs) and
// tools/package-sourcemod.ps1 (server packages).
//
//   bun tools/aot-files.ts       prints the list as JSON

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { aotRoot, repoRoot } from "./aot-source";

/**
 * AOT's own settings that Renown changes, in cfg/sourcemod/aot.cfg.
 * aot_mode: Renown pays for robots on BLU only, so the mercs always play RED.
 * AOT's default puts all humans on BLU on about half of the map loads, where
 * Renown would count no robot at all (#132).
 * aot_default_mission: a map starts with the mission of its own file, as
 * before AOT 1.5.1. AOT's new default is a random one on each map load, so the
 * self-test would play other waves every night and no two runs could be
 * compared. A playlist's mission is still Renown's to pick.
 */
export const AOT_SETTINGS: Readonly<Record<string, string>> = {
	aot_default_mission: "int_big_apple_barricade",
	aot_mode: "defend",
};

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

/** AOT's aot.cfg with Renown's settings; a setting AOT no longer has is an error. */
export function withAotSettings(config: string): string {
	let text = config;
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

/** What the server runs besides aot.smx: the configs, the autoexec config and the missions. */
export async function aotRuntimeFiles(): Promise<AotFile[]> {
	const root = await aotRoot();
	const folders = await Promise.all(
		RUNTIME_FOLDERS.map((folder) =>
			readdir(join(root, folder), { recursive: true, withFileTypes: true })
		)
	);
	const config = await renownAotConfig(root);
	return folders
		.flat()
		.filter((entry) => entry.isFile())
		.map((entry) => {
			const from = join(entry.parentPath, entry.name);
			const to = from.slice(root.length + 1).replaceAll("\\", "/");
			return { from: to === AOT_CONFIG ? config : from, to };
		})
		.sort((a, b) => a.to.localeCompare(b.to));
}

if (import.meta.main) {
	console.log(JSON.stringify(await aotRuntimeFiles()));
}
