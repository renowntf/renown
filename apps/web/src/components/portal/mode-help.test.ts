import { describe, expect, test } from "bun:test";
import { PLAYLISTS } from "@renown/game-data";

import { modeDocsUrl, modeHelpFacts } from "./mode-help-facts";

// The "?" card beside each playlist's name (mode-help.tsx, mode-help-facts.ts).

const DOCS_SECTION = /\/docs\/game-modes#[a-z-]+$/;

describe("mode help", () => {
	test("every playlist links to its own part of the Game modes page", () => {
		for (const playlist of PLAYLISTS) {
			expect(modeDocsUrl(playlist.id)).toMatch(DOCS_SECTION);
		}
	});

	test("every playlist has something to explain", () => {
		for (const playlist of PLAYLISTS) {
			expect(playlist.description.length).toBeGreaterThan(0);
			expect(
				playlist.versusStock.length + playlist.rules.length
			).toBeGreaterThan(0);
		}
	});

	test("a team of 6 names Big Squad only where it can roll", () => {
		const missions = PLAYLISTS.find((p) => p.id === "missions");
		const blitz = PLAYLISTS.find((p) => p.id === "blitz");
		if (!(missions && blitz)) {
			throw new Error("missing playlist");
		}
		const team = (facts: ReturnType<typeof modeHelpFacts>) =>
			facts.find((fact) => fact.label === "Team")?.value;
		expect(team(modeHelpFacts(missions, []))).toBe(
			"Up to 6 mercs, 10 on Big Squad"
		);
		expect(team(modeHelpFacts(missions, ["big_squad"]))).toBe("Up to 10 mercs");
		expect(team(modeHelpFacts(blitz, []))).toBe("Up to 6 mercs");
	});
});
