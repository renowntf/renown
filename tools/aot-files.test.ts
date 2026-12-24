import { describe, expect, test } from "bun:test";

import {
	AOT_RENOWN_SIDE_CVARS,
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
	});

	test("an AOT release without a side setting fails the build", () => {
		expect(() => withAotSettings('aot_enabled "1"\n')).toThrow("aot_mode");
		expect(() =>
			withAotSettings(AOT_CFG.replace('aot_blu_role "attack"', ""))
		).toThrow("aot_blu_role");
	});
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
