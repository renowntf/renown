import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

import {
	buildText,
	packedFile,
	packPath,
	retiredPaths,
	smxHasString,
	withoutRenamedMissions,
} from "./updater-pack";

const SM = "tf/addons/sourcemod";
const SHA = "0123456789abcdef0123456789abcdef01234567";

/** A .smx header (24 bytes) and a data image holding the strings, compressed like spcomp's. */
function fakeSmx(strings: string[], compression = 1): Buffer {
	const header = Buffer.alloc(24);
	header.writeUInt32LE(0x53_50_46_46, 0);
	header.writeUInt16LE(0x01_02, 4);
	header.writeUInt8(compression, 6);
	header.writeUInt32LE(24, 20);
	const image = Buffer.from(`\0\0${strings.join("\0")}\0`, "utf8");
	return Buffer.concat([
		header,
		compression === 1 ? deflateSync(image) : image,
	]);
}

describe("Updater pack", () => {
	test("takes plugins, translations, gamedata, configs and missions; leaves the rest to a full ship", () => {
		for (const path of [
			"addons/sourcemod/plugins/renown.smx",
			"addons/sourcemod/translations/renown.phrases.txt",
			"addons/sourcemod/gamedata/renown.revivemarker.txt",
			"addons/sourcemod/configs/aot/missions/a.cfg",
			"scripts/population/mvm_decoy.pop",
		]) {
			expect(packPath(`tf/${path}`)).toBe(path);
		}
		for (const path of [
			`${SM}/plugins/disabled/old.smx`,
			`${SM}/extensions/rip.ext.so`,
			`${SM}/configs/ripext/ca-bundle.crt`,
			`${SM}/scripting/renown.sp`,
			"tf/cfg/sourcemod/renown.cfg",
			"tf/maps/mvm_decoy.bsp",
			"addons/sourcemod/plugins/renown.smx",
		]) {
			expect(packPath(path)).toBeNull();
		}
	});

	test("refuses paths a server would not take", () => {
		for (const path of [
			"a b.cfg",
			"a(1).cfg",
			"../a.cfg",
			".hidden",
			"x".repeat(200),
		]) {
			expect(() => packPath(`${SM}/configs/${path}`)).toThrow(
				"letters, digits"
			);
		}
	});

	test("stable.txt names the version, the commit, its time, how many files and every file", () => {
		const stamp = {
			aotCommit: SHA,
			builtDay: "2026-12-14",
			commit: SHA,
			committedAt: 1_765_584_000,
			version: "2025.12.13",
		};
		// 0xcbf43926 is CRC-32's published check value for "123456789".
		const file = packedFile(
			"addons/sourcemod/plugins/renown.smx",
			Buffer.from("123456789")
		);
		expect(buildText(stamp, [file])).toBe(
			[
				'"renown"',
				"{",
				'\t"version" "2025.12.13.0123456789"',
				`\t"commit" "${SHA}"`,
				'\t"time" "1765584000"',
				'\t"count" "1"',
				'\t"files"',
				"\t{",
				'\t\t"0" { "path" "addons/sourcemod/plugins/renown.smx" "size" "9" "crc" "xcbf43926" }',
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

	test("the retired list names only paths servers may delete, and none the build has", () => {
		const list = [
			"// a comment",
			"",
			"addons/sourcemod/plugins/old.smx",
			"addons/sourcemod/plugins/disabled/old.smx",
			"addons/sourcemod/gamedata/old.txt",
			"addons/sourcemod/translations/old.phrases.txt",
			"addons/sourcemod/configs/old/a.cfg",
			"addons/sourcemod/configs/old/",
		].join("\n");
		expect(retiredPaths(list, ["addons/sourcemod/plugins/renown.smx"])).toEqual(
			list.split("\n").slice(2)
		);
		for (const path of [
			"addons/sourcemod/configs/core.cfg",
			"addons/sourcemod/configs/",
			"addons/sourcemod/data/renown-updater/running.txt",
			"addons/sourcemod/logs/errors.log",
			"addons/sourcemod/extensions/rip.ext.so",
			"addons/sourcemod/plugins/sub/old.smx",
			"addons/sourcemod/gamedata/",
			"cfg/server.cfg",
			"addons/sourcemod/configs/old/../core.cfg",
		]) {
			expect(() => retiredPaths(path, [])).toThrow("never delete");
		}
		expect(() =>
			retiredPaths("addons/sourcemod/plugins/renown.smx", [
				"addons/sourcemod/plugins/renown.smx",
			])
		).toThrow("still has");
		expect(() =>
			retiredPaths("addons/sourcemod/configs/aot/", [
				"addons/sourcemod/configs/aot/missions/a.cfg",
			])
		).toThrow("still has");
	});

	test("leaves out the missions that have a new file name", () => {
		const config = readFileSync(
			join(
				import.meta.dir,
				"../game/tf/addons/sourcemod/configs/renown_mission_files.cfg"
			),
			"utf8"
		);
		const kept = [
			"addons/sourcemod/plugins/renown.smx",
			"scripts/population/mvm_decoy.pop",
			"scripts/population/mvm_spacepost_rc1b_nor_stellar_smash.pop",
		];
		// The four the AOT sources still have; a build has no new file for them.
		const old = [
			"adv_wormhole_wreck",
			"exp_outworld_oppression",
			"int_stardust_crusade",
			"norm_stellar_smash",
		].map((name) => `scripts/population/${name}.pop`);
		expect(withoutRenamedMissions([...kept, ...old], config)).toEqual(kept);
	});

	test("the repo's retired list passes and names nothing under game/tf", () => {
		const root = join(import.meta.dir, "..");
		const paths = retiredPaths(
			readFileSync(
				join(root, "game/tf/addons/sourcemod/configs/renown_retired.txt"),
				"utf8"
			),
			[]
		);
		expect(paths).toContain("addons/sourcemod/gamedata/tf2.bwree.txt");
		for (const path of paths) {
			expect(existsSync(join(root, "game/tf", path))).toBe(false);
		}
	});
});
