import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { pluginInstaller } from "./plugin-test-install";

let root = "";
let plugins = "";

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "renown-install-test-"));
	plugins = join(root, "sourcemod/plugins");
	await mkdir(plugins, { recursive: true });
	await mkdir(join(root, "work"));
	for (const name of ["renown.smx", "navmesh.smx", "aot_host_check.smx"]) {
		await writeFile(join(plugins, name), name);
	}
});

afterEach(() => rm(root, { force: true, recursive: true }));

test("another check's plugin stays out of a run and is put back after it", async () => {
	const installer = pluginInstaller(
		root,
		join(root, "sourcemod"),
		join(root, "work")
	);
	const build = join(root, "build.smx");
	await writeFile(build, "test build");
	await installer.install(build, "renown.smx");

	expect(await installer.parkTestPlugins()).toEqual(["aot_host_check.smx"]);
	const loaded = (await readdir(plugins)).filter((name) =>
		name.endsWith(".smx")
	);
	expect(loaded.sort()).toEqual(["navmesh.smx", "renown.smx"]);

	await installer.restore();
	expect((await readdir(plugins)).sort()).toEqual([
		"aot_host_check.smx",
		"navmesh.smx",
		"renown.smx",
	]);
	expect(await Bun.file(join(plugins, "renown.smx")).text()).toBe("renown.smx");
});
