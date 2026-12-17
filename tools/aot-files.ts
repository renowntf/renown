// The Attack on Teufort files a Renown server gets besides aot.smx, as paths
// under the server's tf/ folder, with where each one is in the AOT checkout
// (tools/aot-source.ts): the same files the AOT release ships, with Renown's
// the side settings taken out of aot.cfg. Used by tools/plugin-test.ts (test runs) and
// tools/package-sourcemod.ps1 (server packages).
//
//   bun tools/aot-files.ts       prints the list as JSON

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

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
