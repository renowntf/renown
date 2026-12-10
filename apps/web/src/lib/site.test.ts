import { describe, expect, test } from "bun:test";
import { PLAYLISTS } from "@renown/game-data";

import { DESCRIPTION_MAX, fitDescription, SITE_DESCRIPTION } from "./site";

describe("fitDescription", () => {
	test("keeps a short description whole", () => {
		expect(fitDescription("One line.", ["Two.", "Three."])).toBe(
			"One line. Two. Three."
		);
	});

	test("stops the lead at the first sentence that does not fit", () => {
		const lead = `${"a".repeat(100)}. ${"b".repeat(60)}. Short one.`;
		expect(fitDescription(lead)).toBe(`${"a".repeat(100)}.`);
	});

	test("adds each extra sentence that still fits", () => {
		const lead = `${"a".repeat(130)}.`;
		expect(fitDescription(lead, ["x".repeat(30), "Ten words."])).toBe(
			`${lead} Ten words.`
		);
	});

	test("does not cut a sentence at vs. or Co.", () => {
		expect(fitDescription("Mann vs. Machine. Mann Co. counter.", [], 20)).toBe(
			"Mann vs. Machine."
		);
	});

	test("every playlist page fits a search result", () => {
		for (const playlist of PLAYLISTS) {
			const text = fitDescription(playlist.description, [
				`${playlist.durationLabel}, ${playlist.minPlayers} to ${playlist.maxPlayers} mercs.`,
				"Co-op MvM for TF2 on Renown.",
			]);
			expect(text.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
		}
	});
});

test("the site description fits a search result", () => {
	expect(SITE_DESCRIPTION.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
});
