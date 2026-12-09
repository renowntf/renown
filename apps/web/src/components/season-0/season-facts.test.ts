// The season page's medal case shows every season medal with the task of
// the season contract that pays it, in that contract's own words. Its
// Renown-against-MvM lines claim no camera of its own: Renown plays in TF2's
// normal first-person view.

import { expect, test } from "bun:test";

import { SEASON_CONTRACTS } from "@renown/game-data";

import { CHANGES, MEDALS, VERSUS } from "./season-facts";

/** Words of a camera claim: the view, the person it is in, the game it copies. */
const CAMERA_CLAIM = /camera|person|fortnite/i;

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

test("no Renown-against-MvM line claims a camera of its own", () => {
	const words = [
		...VERSUS.flat(),
		...CHANGES.flatMap((change) => [change.title, change.line, change.stock]),
	];
	for (const text of words) {
		expect(text).not.toMatch(CAMERA_CLAIM);
	}
	expect(VERSUS.map(([what]) => what)).not.toContain("How it looks");
});
