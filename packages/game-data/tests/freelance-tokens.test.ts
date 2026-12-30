import { describe, expect, test } from "bun:test";

import { FREELANCE_TOKEN_KEYS, isFreelanceToken } from "../src/index";

describe("the Freelance tokens a merc may pick", () => {
	test("one for each class and each weapon slot", () => {
		expect(FREELANCE_TOKEN_KEYS).toHaveLength(12);
		expect(new Set(FREELANCE_TOKEN_KEYS).size).toBe(12);
		expect(FREELANCE_TOKEN_KEYS).toContain("class:freelance:demoman");
		expect(FREELANCE_TOKEN_KEYS).toContain("weapon:freelance:melee");
		expect(FREELANCE_TOKEN_KEYS.every(isFreelanceToken)).toBe(true);
	});

	test("no better tier and no unknown name", () => {
		for (const key of [
			"class:mercenary:scout",
			"class:freelance:civilian",
			"weapon:freelance:pda",
			"scout",
			"",
			null,
			12,
		]) {
			expect(isFreelanceToken(key)).toBe(false);
		}
	});
});
