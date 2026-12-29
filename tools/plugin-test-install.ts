// The files a local test run puts on the TF2 test server, and puts back
// after: the repo's gamedata and mission file names for renown.smx, and the pinned AOT's aot.smx,
// configs and missions (tools/aot-source.ts). Shared by tools/plugin-test.ts
// and tools/server-browser-check.ts.

import { copyFile, mkdir, readdir, rename, rm } from "node:fs/promises";
import { dirname, join, relative } from "node:path";

import { aotRuntimeFiles, aotScripting } from "./aot-files";
import { compileTestBuild, exists, scriptingRoot } from "./plugin-test-server";

/** Gamedata files renown.smx loads, from game/tf/addons/sourcemod/gamedata. */
export const RENOWN_GAMEDATA = [
	"renown.navmarker.txt",
	"renown.revivemarker.txt",
];

/**
 * Config files the plugin's own tests read, from addons/sourcemod/configs: the
 * mission file names, and the contracts a fresh server starts with (#140).
 */
const RENOWN_CONFIGS = [
	"renown_mission_files.cfg",
	"renown_contracts.seed.cfg",
	"renown_mvm_contracts.seed.cfg",
];

/** A plugin that tests something itself: aot_host_check.smx, robot_test.smx. */
const TEST_PLUGIN = /(?:check|probe|test)\.smx$/i;
const PARKED = ".parked";

export interface PluginInstaller {
	/** Puts a file in place of the server's own, which is kept in `work`. */
	install: (build: string, name: string, folder?: string) => Promise<void>;
	/** Renown's gamedata, and AOT built with the server's spcomp. */
	installRuntime: (withRip: boolean) => Promise<void>;
	/**
	 * Keeps test plugins another check left on the server from loading until
	 * `restore`, and returns their names: such a plugin can play the waves
	 * itself (AOT's host check ended wave 1 of ctf_2fort after 45 s). Call it
	 * after the last `install`.
	 */
	parkTestPlugins: () => Promise<string[]>;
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
		// The names of the Workshop missions' files (mission_files.inc).
		for (const name of RENOWN_CONFIGS) {
			await install(join(scriptingRoot, "../configs", name), name, "configs");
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
	const plugins = join(sourcemod, "plugins");
	const parkTestPlugins = async () => {
		const own = new Set(installed.map(({ path }) => path));
		const others = (await readdir(plugins)).filter(
			(name) => TEST_PLUGIN.test(name) && !own.has(join(plugins, name))
		);
		for (const name of others) {
			await rename(join(plugins, name), join(plugins, name + PARKED));
		}
		return others;
	};
	const restore = async () => {
		// Also those of a run that was killed before it could do this.
		for (const name of await readdir(plugins)) {
			if (name.endsWith(PARKED)) {
				await rename(
					join(plugins, name),
					join(plugins, name.slice(0, -PARKED.length))
				);
			}
		}
		for (const entry of installed) {
			if (entry.had && (await exists(entry.backup))) {
				await copyFile(entry.backup, entry.path);
			} else if (!entry.had) {
				await rm(entry.path, { force: true });
			}
		}
	};
	return { install, installRuntime, parkTestPlugins, restore };
}
