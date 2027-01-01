import { describe, expect, test } from "bun:test";

import { enlistWords } from "./enlist-words";

describe("the Enlist page's words", () => {
	test("once play is open nobody is promised a place on a list", () => {
		for (const words of Object.values(enlistWords(true, "Season 7"))) {
			expect(words).not.toMatch(/enlist|recruit|hold your place/i);
		}
		expect(enlistWords(true, "Season 7").title).toBe("Join Season 7");
	});

	test("before that it calls people to enlist for the season", () => {
		const words = enlistWords(false, "Season 7");
		expect(words.title).toBe("Enlist for Season 7");
		expect(words.description).toContain("hold your place");
	});
});
