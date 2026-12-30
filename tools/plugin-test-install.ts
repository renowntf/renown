// The files a local test run puts on the TF2 test server, and puts back
// after: the repo's gamedata and mission file names for renown.smx, the nav
// meshes the server package ships (game/tf/maps, from tf-assets), and the
// pinned AOT's aot.smx, configs and missions (tools/aot-source.ts). Shared by
// tools/plugin-test.ts and tools/server-browser-check.ts.

import { chmod, copyFile, mkdir, readdir, rename, rm } from "node:fs/promises";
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
 * mission file names, the contracts a fresh server starts with (#140), and the
 * trails (trails_tests.inc).
 */
const RENOWN_CONFIGS = [
	"renown_mission_files.cfg",
	"renown_contracts.seed.cfg",
	"renown_mvm_contracts.seed.cfg",
	"trails-list.cfg",
];

/** A plugin that tests something itself: aot_host_check.smx, robot_test.smx. */
const TEST_PLUGIN = /(?:check|probe|test)\.smx$/i;
const PARKED = ".parked";

/**
 * Copies a file over another that may be read-only: the tf-assets files
 * (nav meshes) are, and so is a copy of one.
 */
async function place(from: string, to: string): Promise<void> {
	await chmod(to, 0o644).catch(() => undefined);
	await copyFile(from, to);
	await chmod(to, 0o644);
}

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
			await place(path, backup);
		}
		installed.push({ backup, had, path });
		await mkdir(join(sourcemod, folder), { recursive: true });
		await place(build, path);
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
		// The nav meshes the live servers get with the package: without them
		// AOT makes one on a map that has none and loads the map again, in
		// the middle of the map's checks (#164).
		const navs = join(scriptingRoot, "../../../maps");
		const maps = relative(sourcemod, join(server, "tf", "maps")).replaceAll(
			"\\",
			"/"
		);
		for (const name of (await exists(navs)) ? await readdir(navs) : []) {
			if (name.endsWith(".nav")) {
				await install(join(navs, name), name, maps);
			}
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
				await place(entry.backup, entry.path);
			} else if (!entry.had) {
				await rm(entry.path, { force: true });
			}
		}
	};
	return { install, installRuntime, parkTestPlugins, restore };
}
