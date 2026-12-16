import { describe, expect, test } from "bun:test";

import { withAotSettings } from "./aot-files";

describe("Renown's aot.cfg", () => {
	test("mercs always play RED; every other line stays as AOT wrote it", () => {
		const aot =
			'// Who the humans play\naot_mode "team"\n\naot_team_start "random"\n';
		expect(withAotSettings(aot)).toBe(
			'// Who the humans play\naot_mode "defend"\n\naot_team_start "random"\n'
		);
	});

	test("an AOT release without the setting fails the build", () => {
		expect(() => withAotSettings('aot_enabled "1"\n')).toThrow("aot_mode");
	});
});
