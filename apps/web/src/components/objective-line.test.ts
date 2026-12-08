// The task a season board shows for a contract says what the game server
// counts: a season or weapon mastery contract shows the task its data was
// written with (so "as Medic" or "with the Knife" is never dropped), and a
// Smissmas contract, whose description is a story line, says it from what it
// counts in the same words.

import { describe, expect, test } from "bun:test";

import {
	MASTERY_CONTRACTS,
	SEASON_CONTRACTS,
	SMISSMAS_CONTRACTS,
} from "@renown/game-data";

import { objectiveLine, progressLine } from "./playlist-data";

describe("objectiveLine", () => {
	test("every season and weapon mastery contract shows its own task", () => {
		for (const contract of [...SEASON_CONTRACTS, ...MASTERY_CONTRACTS]) {
			expect(objectiveLine(contract)).toBe(contract.description);
		}
	});

	test("a Tank counts for every merc who hit it, on every board", () => {
		const tankRows = [...SEASON_CONTRACTS, ...SMISSMAS_CONTRACTS].filter(
			(contract) => contract.statKey === "tanksDestroyed"
		);
		expect(tankRows.length).toBeGreaterThan(1);
		for (const contract of tankRows) {
			expect(objectiveLine(contract)).toStartWith("Help destroy ");
			expect(objectiveLine(contract)).toEndWith(" Tanks");
		}
	});

	test("each Smissmas contract says its task, not its story line", () => {
		for (const contract of SMISSMAS_CONTRACTS) {
			const line = objectiveLine(contract);
			expect(line).not.toBe(contract.description);
			expect(line).toContain(contract.goal.toLocaleString("en-US"));
		}
	});

	test("a Smissmas task uses the season board's words for the same count", () => {
		for (const contract of SMISSMAS_CONTRACTS) {
			const twin = SEASON_CONTRACTS.find(
				(season) => season.statKey === contract.statKey
			);
			if (!twin) {
				continue;
			}
			const words = (line: string, goal: number) =>
				line.replace(goal.toLocaleString("en-US"), "N");
			expect(words(objectiveLine(contract), contract.goal)).toBe(
				words(twin.description, twin.goal)
			);
		}
	});
});

describe("progressLine", () => {
	test("says what it counts on a season contract", () => {
		const tanks = SEASON_CONTRACTS.find(
			(contract) => contract.statKey === "tanksDestroyed"
		);
		if (!tanks) {
			throw new Error("No season Tank contract");
		}
		expect(progressLine({ ...tanks, progress: 2 })).toBe(
			`2 of ${tanks.goal} Tanks`
		);
	});
});
