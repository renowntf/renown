// The season page's medal case shows every season medal with the task of
// the season contract that pays it, in that contract's own words.

import { expect, test } from "bun:test";

import { SEASON_CONTRACTS } from "@renown/game-data";

import { MEDALS } from "./season-facts";

test("one medal per season contract, each with the contract's task", () => {
	expect(MEDALS.length).toBe(SEASON_CONTRACTS.length);
	for (const contract of SEASON_CONTRACTS) {
		const id = contract.badge.toLowerCase().replaceAll(" ", "-");
		const medal = MEDALS.find(([medalId]) => medalId === id);
		expect(medal?.[2]).toBe(contract.description);
	}
});

test("the Tank medal says what is counted", () => {
	expect(MEDALS.find(([id]) => id === "tank-buster")?.[2]).toBe(
		"Help destroy 6 Tanks"
	);
});
