import { describe, expect, test } from "bun:test";
import { BATTLE_PASS_THEME_IDS, MAX_PASS_LEVELS } from "@renown/game-data";

import { parsePassSeason, passDescription, passOgCard } from "./pass-meta";

// The /pass description and share card read the pass length off the live
// season (GET /api/renown/tunables), never a default (S-13).

const SIXTY = { passLevels: 60 };
const ANY_LENGTH = /\d+ levels|level \d/;
const ANY_NUMBER = /\d/;

describe("the /pass share card and description", () => {
	test("a season of 60 levels says 60 on the card", () => {
		const card = passOgCard(SIXTY);
		expect(card.stats).toContainEqual({ label: "Levels", value: "60" });
		expect(card.stats).toContainEqual({ label: "Milestones", value: "6" });
		expect(card.lines?.[0]).toBe(
			"A reward on every level and a headline reward at level 60."
		);
	});

	test("a season of 60 levels says 60 in the description", () => {
		expect(passDescription(SIXTY)).toContain("60 levels of Mann vs. Machine");
		expect(passDescription(SIXTY)).toContain("headline reward at level 60.");
	});

	test("without the API they name no length at all", () => {
		const card = passOgCard(null);
		expect(card.stats).toEqual([
			{ label: "Themes", value: String(BATTLE_PASS_THEME_IDS.length) },
		]);
		expect(JSON.stringify(card)).not.toMatch(ANY_LENGTH);
		expect(passDescription(null)).not.toMatch(ANY_NUMBER);
	});

	test("the season is read off the API's answer, at most the cap", () => {
		expect(parsePassSeason({ season: { passLevels: 60 } })).toEqual(SIXTY);
		expect(parsePassSeason({ season: { passLevels: 400 } })).toEqual({
			passLevels: MAX_PASS_LEVELS,
		});
		expect(parsePassSeason({ season: {} })).toBeNull();
		expect(parsePassSeason({ season: { passLevels: "60" } })).toBeNull();
		expect(parsePassSeason(null)).toBeNull();
	});
});
