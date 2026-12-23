import { describe, expect, test } from "bun:test";

import { returnPathIn } from "./return-path";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;

describe("the page to come back to after signing in again", () => {
	test("is kept for a quarter of an hour", () => {
		const kept = `${NOW} /admin/team?tab=mods`;
		expect(returnPathIn(kept, NOW)).toBe("/admin/team?tab=mods");
		expect(returnPathIn(kept, NOW + 15 * MINUTE)).toBe("/admin/team?tab=mods");
		expect(returnPathIn(kept, NOW + 15 * MINUTE + 1)).toBeNull();
		expect(returnPathIn(kept, NOW - 1)).toBeNull();
	});

	test("is a page of this site and nothing else", () => {
		for (const path of [
			"https://example.com",
			"//example.com",
			"/\\example.com",
			"javascript:alert(1)",
			"",
		]) {
			expect(returnPathIn(`${NOW} ${path}`, NOW)).toBeNull();
		}
		expect(returnPathIn("/admin", NOW)).toBeNull();
		expect(returnPathIn(null, NOW)).toBeNull();
	});
});
