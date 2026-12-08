// A contract's pay line names only what the contract really pays: its XP,
// the metal the API credits for it, a catalog item and a season medal. No
// built-in contract's line names an item the catalog lacks.

import { describe, expect, test } from "bun:test";

import {
	AOT_ROUTE_CONTRACTS,
	CONTRACTS,
	contractMetalScrap,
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
	test("a mission contract pays 1 Refined and nothing else", () => {
		const [clear] = MVM_MISSION_CONTRACTS;
		expect(clear && rewardLine(clear)).toBe("1 Refined");
	});

	test("dailies, weeklies and route dailies pay their metal", () => {
		expect(rewardLine(byId("daily-decoy-assists"))).toBe("1 Scrap");
		expect(rewardLine(byId("weekly-bigrock-mission"))).toBe("1 Reclaimed");
		const route = AOT_ROUTE_CONTRACTS.find(
			(entry) => entry.cadence === "daily"
		);
		expect(route && rewardLine(route)).toBe("1 Reclaimed");
	});

	test("a season contract pays its medal and 1 Refined", () => {
		const tank = SEASON_CONTRACTS.find(
			(entry) => entry.id === "season-tank-buster"
		);
		expect(tank && rewardLine(tank)).toBe("1 Refined · Tank buster");
	});

	test("a team objective pays nothing, and says so", () => {
		const team = byId("expedition-protect-engineers");
		expect(contractMetalScrap(team)).toBe(0);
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
