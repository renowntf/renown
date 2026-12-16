import { describe, expect, test } from "bun:test";
import { deflateSync } from "node:zlib";

import { buildText, packedFile, packPath, smxHasString } from "./updater-pack";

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

	test("stable.txt names the version, the commit, its time and every file", () => {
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
});
