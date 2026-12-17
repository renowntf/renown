import { describe, expect, test } from "bun:test";

import { withAotSettings } from "./aot-files";

describe("Renown's aot.cfg", () => {
	test("mercs always play RED on the map's own mission; every other line stays as AOT wrote it", () => {
		const aot =
			'aot_default_mission "random"\n// Who the humans play\naot_mode "team"\n\naot_team_start "random"\n';
		expect(withAotSettings(aot)).toBe(
			'aot_default_mission "int_big_apple_barricade"\n// Who the humans play\naot_mode "defend"\n\naot_team_start "random"\n'
		);
	});

	test("an AOT release without the setting fails the build", () => {
		expect(() => withAotSettings('aot_default_mission "random"\n')).toThrow(
			"aot_mode"
		);
	});
});
