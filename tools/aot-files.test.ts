import { describe, expect, test } from "bun:test";

import { poolMapFile, withAotSettings } from "./aot-files";

describe("Renown's aot.cfg", () => {
	test("mercs always play RED, pool maps run Machine Massacre; every other line stays as AOT wrote it", () => {
		const aot =
			'// Who the humans play\naot_mode "team"\n\naot_team_start "random"\naot_default_mission "int_big_apple_barricade"\n';
		expect(withAotSettings(aot)).toBe(
			'// Who the humans play\naot_mode "defend"\n\naot_team_start "random"\naot_default_mission "adv_machine_massacre"\n'
		);
	});

	test("an AOT release without the setting fails the build", () => {
		expect(() => withAotSettings('aot_enabled "1"\n')).toThrow("aot_mode");
	});

	test("a pool map with its own mission lists it in its map file", () => {
		expect(poolMapFile("pass_district", "int_big_apple_barricade")).toContain(
			"[missions]\nmission = int_big_apple_barricade\n"
		);
	});
});
