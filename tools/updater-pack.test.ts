import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

import { packFile, smxHasString, updateFileText } from "./updater-pack";

const SM = "tf/addons/sourcemod";
const SHA = "0123456789abcdef0123456789abcdef01234567";

/** A .smx header (24 bytes) and a data image holding the strings, compressed like spcomp's. */
function fakeSmx(strings: string[], compression = 1): Buffer {
	const header = Buffer.alloc(24);
	header.writeUInt32LE(0x53504646, 0);
	header.writeUInt16LE(0x0102, 4);
	header.writeUInt8(compression, 6);
	header.writeUInt32LE(24, 20);
	const image = Buffer.from(`\0\0${strings.join("\0")}\0`, "utf8");
	return Buffer.concat([
		header,
		compression === 1 ? deflateSync(image) : image,
	]);
}

describe("Updater pack", () => {
	test("lists plugins, translations, gamedata and configs; leaves the rest to the game autoship", () => {
		expect(packFile(`${SM}/plugins/renown.smx`)).toEqual({
			from: `${SM}/plugins/renown.smx`,
			listed: "Path_SM/plugins/renown.smx",
			url: "plugins/renown.smx",
		});
		expect(packFile(`${SM}/translations/renown.phrases.txt`)?.listed).toBe(
			"Path_SM/translations/renown.phrases.txt"
		);
		expect(packFile(`${SM}/gamedata/renown.revivemarker.txt`)?.url).toBe(
			"gamedata/renown.revivemarker.txt"
		);
		expect(packFile(`${SM}/configs/aot/missions/a.cfg`)?.url).toBe(
			"configs/aot/missions/a.cfg"
		);
		for (const path of [
			`${SM}/plugins/disabled/old.smx`,
			`${SM}/extensions/rip.ext.so`,
			`${SM}/scripting/renown.sp`,
			"tf/cfg/sourcemod/renown.cfg",
			"tf/maps/mvm_decoy.bsp",
			"tf/scripts/population/mvm_decoy.pop",
		]) {
			expect(packFile(path)).toBeNull();
		}
	});

	test("refuses paths Updater cannot list or fetch", () => {
		expect(() => packFile(`${SM}/configs/a b.cfg`)).toThrow("quotes");
		expect(() => packFile(`${SM}/configs/${"x".repeat(64)}.cfg`)).toThrow(
			"too long"
		);
		expect(() => packFile(`${SM}/configs/${"a/".repeat(15)}x.cfg`)).toThrow(
			"too long"
		);
	});

	test("the update file names the version, the commit and every file", () => {
		const files = [
			`${SM}/translations/renown.phrases.txt`,
			`${SM}/plugins/renown.smx`,
		].flatMap((path) => packFile(path) ?? []);
		const text = updateFileText("2026.12.13.0123456789", SHA, files);
		expect(text).toBe(
			[
				'"Updater"',
				"{",
				'\t"Information"',
				"\t{",
				'\t\t"Version"',
				"\t\t{",
				'\t\t\t"Latest"\t"2026.12.13.0123456789"',
				"\t\t}",
				'\t\t"Notes"\t"Renown 2026.12.13.0123456789"',
				`\t\t"Notes"\t"https://github.com/renowntf/renown/commit/${SHA}"`,
				"\t}",
				'\t"Files"',
				"\t{",
				'\t\t"Plugin"\t"Path_SM/plugins/renown.smx"',
				'\t\t"Plugin"\t"Path_SM/translations/renown.phrases.txt"',
				"\t}",
				"}",
				"",
			].join("\n")
		);
	});

	test("finds the version inside a compiled plugin, compressed or not", () => {
		const version = "2026.12.13.0123456789";
		expect(smxHasString(fakeSmx(["Renown", version]), version)).toBe(true);
		expect(smxHasString(fakeSmx(["Renown", version], 0), version)).toBe(true);
		expect(
			smxHasString(fakeSmx(["Renown", "2026.12.13.ffffffffff"]), version)
		).toBe(false);
		// A longer string that starts with it is another version.
		expect(smxHasString(fakeSmx([`${version}0`]), version)).toBe(false);
		expect(() =>
			smxHasString(Buffer.from("not a plugin, not a plugin."), version)
		).toThrow(".smx");
	});
});

const PUBLISH = join(import.meta.dir, "updater-publish.sh");
const V1 = "2026.12.13.0123456789";
const V2 = "2026.12.14.abcdef0123";

function publish(root: string, ...args: string[]) {
	const run = spawnSync("bash", [PUBLISH, root, ...args], { encoding: "utf8" });
	return { code: run.status, out: `${run.stdout}${run.stderr}` };
}

function build(dir: string, version: string, smx = version): string {
	const folder = join(dir, "out", "builds", version);
	mkdirSync(join(folder, "plugins"), { recursive: true });
	writeFileSync(join(folder, "plugins", "renown.smx"), smx);
	writeFileSync(
		join(folder, "renown.txt"),
		`"Updater"\n{\n\t"Information"\n\t{\n\t\t"Version"\n\t\t{\n\t\t\t"Latest"\t"${version}"\n\t\t}\n\t}\n}\n`
	);
	writeFileSync(join(folder, "build.json"), JSON.stringify({ smx, version }));
	return folder;
}

describe.skipIf(process.platform === "win32")("Updater publish", () => {
	test("adds builds, moves channels, promotes and rolls back", () => {
		const dir = mkdtempSync(join(tmpdir(), "renown-publish-"));
		const root = join(dir, "sm");
		try {
			expect(publish(root, "add", build(dir, V1)).code).toBe(0);
			expect(publish(root, "set", "test", V1).out).toContain(
				`test: none -> ${V1}`
			);
			// A plain folder, not a link: the host is object storage.
			expect(lstatSync(join(root, "test")).isDirectory()).toBe(true);
			expect(
				readFileSync(join(root, "test", "plugins", "renown.smx"), "utf8")
			).toBe(V1);
			expect(publish(root, "promote").out).toContain(`stable: none -> ${V1}`);

			expect(publish(root, "add", build(dir, V2)).code).toBe(0);
			publish(root, "set", "test", V2);
			publish(root, "promote");
			expect(
				JSON.parse(readFileSync(join(root, "channels.json"), "utf8"))
			).toEqual({ stable: V2, test: V2 });

			// A bad build is pulled back to the one before it.
			expect(publish(root, "rollback", "stable").out).toContain(
				`stable: ${V2} -> ${V1}`
			);
			expect(
				readFileSync(join(root, "stable", "plugins", "renown.smx"), "utf8")
			).toBe(V1);
			expect(publish(root, "status").out).toBe(`test ${V2}\nstable ${V1}\n`);

			// Each channel's update file goes up after its files.
			const order = publish(root, "upload-list").out.trim().split("\n");
			expect(order).toContain(`builds/${V1}/plugins/renown.smx`);
			for (const channel of ["test", "stable"]) {
				expect(order.indexOf(`${channel}/renown.txt`)).toBeGreaterThan(
					order.indexOf(`${channel}/plugins/renown.smx`)
				);
			}
			expect(order.at(-3)).toBe("channels.json");
			expect(order.some((path) => path.includes("/."))).toBe(false);

			// Builds never change, and channels only point at real builds.
			expect(publish(root, "add", build(dir, V1)).out).toContain(
				"already there"
			);
			const changed = publish(
				root,
				"add",
				build(join(dir, "other"), V1, "other bytes")
			);
			expect(changed.code).toBe(1);
			expect(changed.out).toContain("a build never changes");
			expect(publish(root, "set", "test", "2026.12.15.0000000000").code).toBe(
				1
			);
			expect(publish(root, "set", "live", V1).code).toBe(1);

			// Prune keeps what channels and recent moves use.
			publish(root, "prune", "1");
			expect(existsSync(join(root, "builds", V1))).toBe(true);
			expect(existsSync(join(root, "builds", V2))).toBe(true);
		} finally {
			rmSync(dir, { force: true, recursive: true });
		}
	});
});
