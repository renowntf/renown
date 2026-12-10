// A contract's pay line names only what the contract really pays: its XP,
// the bars the API credits for it, a catalog item and a season medal. No
// built-in contract's line names an item the catalog lacks.

import { describe, expect, test } from "bun:test";

import {
	AOT_ROUTE_CONTRACTS,
	CONTRACTS,
	contractBars,
	MVM_MISSION_CONTRACTS,
	SEASON_CONTRACTS,
} from "@renown/game-data";

import { rewardLine } from "./playlist-data";

function byId(id: string) {
	const contract = CONTRACTS.find((entry) => entry.id === id);
	if (!contract) {
		throw new Error(`No contract ${id}`);
	}
	return contract;
}

describe("contract pay line", () => {
	test("a mission contract pays 9 bars and nothing else", () => {
		const [clear] = MVM_MISSION_CONTRACTS;
		expect(clear && rewardLine(clear)).toBe("9 Australium bars");
	});

	test("dailies, weeklies and route dailies pay their bars", () => {
		expect(rewardLine(byId("daily-decoy-assists"))).toBe("1 Australium bar");
		expect(rewardLine(byId("weekly-bigrock-mission"))).toBe(
			"3 Australium bars"
		);
		const route = AOT_ROUTE_CONTRACTS.find(
			(entry) => entry.cadence === "daily"
		);
		expect(route && rewardLine(route)).toBe("3 Australium bars");
	});

	test("a season contract pays its medal and 9 bars", () => {
		const tank = SEASON_CONTRACTS.find(
			(entry) => entry.id === "season-tank-buster"
		);
		expect(tank && rewardLine(tank)).toBe("9 Australium bars · Tank buster");
	});

	test("a team objective pays nothing, and says so", () => {
		const team = byId("expedition-protect-engineers");
		expect(contractBars(team)).toBe(0);
		expect(rewardLine(team)).toBe("No pay of its own");
	});

	test("no built-in line names an item outside the catalog", () => {
		for (const contract of [...CONTRACTS, ...SEASON_CONTRACTS]) {
			const line = rewardLine(contract);
			expect(line).not.toContain("banner");
			expect(line).not.toContain("cosmetic");
		}
	});
});
