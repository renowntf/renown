// The Attack on Teufort files a Renown server gets besides aot.smx, as paths
// under the server's tf/ folder, with where each one is in the AOT checkout
// (tools/aot-source.ts): the same files the AOT release ships. Used by
// tools/plugin-test.ts (test runs) and tools/package-sourcemod.ps1 (server
// packages).
//
//   bun tools/aot-files.ts       prints the list as JSON

import { readdir } from "node:fs/promises";
import { join } from "node:path";

import { aotRoot } from "./aot-source";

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

/** What the server runs besides aot.smx: the configs, the autoexec config and the missions. */
export async function aotRuntimeFiles(): Promise<AotFile[]> {
	const root = await aotRoot();
	const folders = await Promise.all(
		RUNTIME_FOLDERS.map((folder) =>
			readdir(join(root, folder), { recursive: true, withFileTypes: true })
		)
	);
	return folders
		.flat()
		.filter((entry) => entry.isFile())
		.map((entry) => {
			const from = join(entry.parentPath, entry.name);
			return { from, to: from.slice(root.length + 1).replaceAll("\\", "/") };
		})
		.sort((a, b) => a.to.localeCompare(b.to));
}

if (import.meta.main) {
	console.log(JSON.stringify(await aotRuntimeFiles()));
}
