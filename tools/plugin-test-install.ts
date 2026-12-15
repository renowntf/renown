// The files a local test run puts on the TF2 test server, and puts back
// after: the repo's gamedata for renown.smx, and the pinned AOT's aot.smx,
// configs and missions (tools/aot-source.ts). Shared by tools/plugin-test.ts
// and tools/server-browser-check.ts.

import { copyFile, mkdir, rm } from "node:fs/promises";
import { dirname, join, relative } from "node:path";

import { aotRuntimeFiles, aotScripting } from "./aot-files";
import { compileTestBuild, exists, scriptingRoot } from "./plugin-test-server";

/** Gamedata files renown.smx loads, from game/tf/addons/sourcemod/gamedata. */
export const RENOWN_GAMEDATA = ["renown.revivemarker.txt"];

export interface PluginInstaller {
	/** Puts a file in place of the server's own, which is kept in `work`. */
	install: (build: string, name: string, folder?: string) => Promise<void>;
	/** Renown's gamedata, and AOT built with the server's spcomp. */
	installRuntime: (withRip: boolean) => Promise<void>;
	/** Puts every replaced file back, and removes the ones the server lacked. */
	restore: () => Promise<void>;
}

export function pluginInstaller(
	server: string,
	sourcemod: string,
	work: string
): PluginInstaller {
	// Every file the run replaces, and where the server's own copy waits.
	const installed: { backup: string; had: boolean; path: string }[] = [];
	const install = async (build: string, name: string, folder = "plugins") => {
		const path = join(sourcemod, folder, name);
		const backup = join(
			work,
			`${folder.replace(/[\\/.]+/g, "_")}-${name}.server`
		);
		const had = await exists(path);
		if (had) {
			await copyFile(path, backup);
		}
		installed.push({ backup, had, path });
		await mkdir(join(sourcemod, folder), { recursive: true });
		await copyFile(build, path);
	};
	const installRuntime = async (withRip: boolean) => {
		// Gamedata renown.smx ships with (revives.inc): the run uses the repo's
		// copy, as a deploy would.
		for (const name of RENOWN_GAMEDATA) {
			await install(join(scriptingRoot, "../gamedata", name), name, "gamedata");
		}
		// AOT, the game mode Renown runs on normal maps: the pinned AOT's
		// aot.smx, its configs and missions (the release's file list).
		await install(
			await compileTestBuild(
				sourcemod,
				work,
				withRip,
				join(await aotScripting(), "aot.sp"),
				[]
			),
			"aot.smx"
		);
		for (const { from, to } of await aotRuntimeFiles()) {
			const folder = relative(
				sourcemod,
				join(server, "tf", dirname(to))
			).replaceAll("\\", "/");
			await install(from, to.replace(/^.*\//, ""), folder);
		}
	};
	const restore = async () => {
		for (const entry of installed) {
			if (entry.had && (await exists(entry.backup))) {
				await copyFile(entry.backup, entry.path);
			} else if (!entry.had) {
				await rm(entry.path, { force: true });
			}
		}
	};
	return { install, installRuntime, restore };
}
