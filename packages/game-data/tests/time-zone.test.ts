import { expect, test } from "bun:test";

import { isTimeZone } from "../src/index";

test("a time zone is a name the runtime knows", () => {
	for (const zone of ["UTC", "Asia/Singapore", "America/New_York"]) {
		expect(isTimeZone(zone)).toBe(true);
	}
	for (const other of ["", "Mars/Base", "x".repeat(65), 8, null, undefined]) {
		expect(isTimeZone(other)).toBe(false);
	}
});
