import { describe, expect, test } from "bun:test";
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
		expect(() => packFile(`${SM}/configs/a b.cfg`)).toThrow("letters, digits");
		expect(() => packFile(`${SM}/configs/a(1).cfg`)).toThrow("letters, digits");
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
