import { describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import {
	AOT_RENOWN_SIDE_CVARS,
	aotServerMaps,
	poolMapFile,
	runtimeEntries,
	withAotSettings,
	withMissionFix,
} from "./aot-files";

const AOT_CFG = [
	"// Who the humans play",
	'aot_mode "team"',
	"",
	'aot_team_start "random"',
	'aot_blu_role "attack"',
	'aot_attack_time "480"',
	'aot_team_vote "1"',
	'aot_team_vote_percent "0.6"',
	'aot_default_mission "int_big_apple_barricade"',
	"",
].join("\n");

describe("Renown's aot.cfg", () => {
	test("leaves the side to the Renown plugin; every other line stays as AOT wrote it", () => {
		const config = withAotSettings(AOT_CFG);
		for (const name of AOT_RENOWN_SIDE_CVARS) {
			expect(config).not.toMatch(new RegExp(`^${name} `, "m"));
			expect(config).toContain(`// ${name}: set by Renown for each mission`);
		}
		expect(config).toContain("// Who the humans play\n");
		expect(config).toContain('aot_attack_time "480"');
		expect(config).toContain('aot_team_vote_percent "0.6"');
		// Pool maps run Machine Massacre (#164).
		expect(config).toContain('aot_default_mission "adv_machine_massacre"');
	});

	test("an AOT release without a side setting fails the build", () => {
		expect(() => withAotSettings('aot_enabled "1"\n')).toThrow("aot_mode");
		expect(() =>
			withAotSettings(AOT_CFG.replace('aot_blu_role "attack"', ""))
		).toThrow("aot_blu_role");
		expect(() =>
			withAotSettings(
				AOT_CFG.replace('aot_default_mission "int_big_apple_barricade"', "")
			)
		).toThrow("aot_default_mission");
	});

	test("a pool map with its own mission lists it in its map file", () => {
		expect(poolMapFile("pass_district", "int_big_apple_barricade")).toContain(
			"[missions]\nmission = int_big_apple_barricade\n"
		);
	});
});

test("an Attack on Teufort server plays the whole pool, without the Smissmas maps", () => {
	const maps = aotServerMaps();
	expect(new Set(maps).size).toBe(maps.length);
	expect(maps.length).toBeGreaterThan(100);
	// Upward and Foundry have their own mission; Slime is a pool map.
	expect(maps).toEqual(
		expect.arrayContaining(["pl_upward", "cp_foundry", "koth_slime"])
	);
	expect(maps).not.toContain("koth_fjord");
	// Out of the pool: no nav mesh.
	expect(maps).not.toContain("arena_perks");
	for (const map of maps) {
		expect(map).toMatch(/^[a-z0-9_]+$/);
	}
});

test("the server gets AOT's gamedata and chat texts, once AOT has them", async () => {
	const root = await mkdtemp(join(tmpdir(), "aot-files-"));
	const add = async (file: string) => {
		await mkdir(dirname(join(root, file)), { recursive: true });
		await writeFile(join(root, file), "");
	};
	const names = async () =>
		(await runtimeEntries(root))
			.map((entry) =>
				join(entry.parentPath, entry.name)
					.slice(root.length + 1)
					.replaceAll("\\", "/")
			)
			.sort();
	try {
		const old = [
			"addons/sourcemod/configs/aot/maps.cfg",
			"cfg/sourcemod/aot.cfg",
			"scripts/population/robot_giant.pop",
		];
		await Promise.all([...old, "addons/sourcemod/scripting/aot.sp"].map(add));
		expect(await names()).toEqual(old);
		const newer = [
			"addons/sourcemod/gamedata/aot.games.txt",
			"addons/sourcemod/translations/aot.phrases.txt",
			"addons/sourcemod/translations/de/aot.phrases.txt",
		];
		await Promise.all(newer.map(add));
		expect(await names()).toEqual([...old, ...newer].sort());
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

test("groups of robots that waited for each other no longer do; other files stay", () => {
	const cliffside = "scripts/population/int_cliffside_clashing.pop";
	const tanks =
		"\t\t\tName\tw5_tanks\r\n\t\t\tWaitForAllDead\tw5_giant\r\n\t\t\tName\tw5_tanks\r\n\t\t\tWaitForAllSpawned\tw5_giant2\r\n";
	const fixed = withMissionFix(cliffside, tanks);
	expect(fixed).toBe(
		tanks.replace("w5_tanks\r\n\t\t\tWaitForAllSpawned", "w5_tanks2\r\n\t\t\tWaitForAllSpawned")
	);
	// AOT's own repair is the same, so a newer pin changes nothing.
	expect(withMissionFix(cliffside, fixed)).toBe(fixed);
	expect(
		withMissionFix(
			"scripts/population/adv_endothermic_espionage.pop",
			"Name\tWave6b\n\t\t\tWaitForAllDead\tWave6c\n"
		)
	).toBe("Name\tWave6b\n\t\t\tWaitForAllDead\tWave6a\n");
	expect(withMissionFix("scripts/population/adv_rodeotron.pop", tanks)).toBe(
		tanks
	);
});
