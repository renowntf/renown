import { describe, expect, test } from "bun:test";

import {
	CLASS_MASTERY_CONTRACTS,
	CONTRACTS,
	classMasterySnapshot,
	GRAND_MASTERY_KEY,
	MASTERY_EVENT_ACTORS,
	MAX_SERVER_CONTRACTS,
	type MasteryContractState,
	masteryRanksHeld,
	masteryStrike,
	masteryTitles,
	normalizeAdminContract,
	parseMasteryContractId,
	withClassMasteryContracts,
} from "../src/index";

const done = (progress = 1): MasteryContractState => ({
	completed: true,
	progress,
});

describe("class mastery contracts", () => {
	test("45 contracts, each with a known actor and its class filter", () => {
		expect(CLASS_MASTERY_CONTRACTS).toHaveLength(45);
		expect(new Set(CLASS_MASTERY_CONTRACTS.map((c) => c.id)).size).toBe(45);
		for (const row of CLASS_MASTERY_CONTRACTS) {
			expect(row.event && MASTERY_EVENT_ACTORS[row.event]).toBeTruthy();
			expect(row.filters?.player_class).toBeTruthy();
			// An empty amount field counts each event once on the game server.
			expect(row.amountField).toBeDefined();
			expect(row.mode).toBe("any");
			expect(row.displayName?.length ?? 0).toBeLessThanOrEqual(96);
			expect(normalizeAdminContract(row).id).toBe(row.id ?? "");
			// The plugin keeps a filter value in 160 characters.
			for (const value of Object.values(row.filters ?? {})) {
				expect(value.length).toBeLessThan(160);
			}
		}
		const pyro5 = CLASS_MASTERY_CONTRACTS.find(
			(c) => c.id === "class-mastery-pyro-5"
		);
		expect(pyro5?.reward?.title).toBe("Pyro Master");
		expect(pyro5?.reward?.bonusXp).toBe(2000);
	});

	test("the mastery contracts fit next to the stock list on a game server", () => {
		const list = withClassMasteryContracts(CONTRACTS);
		expect(list.length).toBe(CONTRACTS.length + 45);
		expect(list.length).toBeLessThanOrEqual(MAX_SERVER_CONTRACTS);
		// Running it again adds nothing.
		expect(withClassMasteryContracts(list)).toBe(list);
	});

	test("ids parse back to class and rank", () => {
		expect(parseMasteryContractId("class-mastery-pyro-5")).toEqual({
			classId: "pyro",
			rank: 5,
		});
		expect(parseMasteryContractId("class-mastery-civilian-1")).toBeNull();
		expect(parseMasteryContractId("mission-bigrock")).toBeNull();
	});

	test("rank counts done contracts in order from Rank I", () => {
		const contracts = new Map<string, MasteryContractState>([
			["class-mastery-pyro-1", done(100)],
			["class-mastery-pyro-2", { completed: false, progress: 120 }],
			["class-mastery-pyro-3", done(15)],
			["class-mastery-heavy-2", done(400)],
			["class-mastery-scout-1", { completed: false, progress: 9999 }],
		]);
		const snapshot = classMasterySnapshot(contracts);
		expect(snapshot.pyro).toEqual({ progress: 120, rank: 1 });
		// Rank II done without Rank I is no rank yet.
		expect(snapshot.heavy).toBeUndefined();
		// Progress is capped at the goal.
		expect(snapshot.scout).toEqual({ progress: 100, rank: 0 });
		expect(snapshot.soldier).toBeUndefined();
	});

	test("all nine Masters give Grand Mercenary, and titles take the best rank", () => {
		const contracts = new Map<string, MasteryContractState>();
		for (const row of CLASS_MASTERY_CONTRACTS) {
			contracts.set(row.id ?? "", done());
		}
		const held = masteryRanksHeld(classMasterySnapshot(contracts));
		expect(held).toHaveLength(46);
		expect(held).toContain(GRAND_MASTERY_KEY);
		const titles = masteryTitles(held);
		expect(titles).toContain("Pyro Master");
		expect(titles).not.toContain("Pyro Recruit");
		expect(titles.at(-1)).toBe("Grand Mercenary");
		expect(masteryTitles(["pyro:1", "pyro:3"])).toEqual(["Pyro Veteran"]);
	});

	test("strike news says what to pay and announce", () => {
		expect(masteryStrike("pyro:5")).toEqual({
			classId: "pyro",
			name: "Pyro mastery V",
			rank: 5,
			title: "Pyro Master",
			xp: 2000,
		});
		expect(masteryStrike(GRAND_MASTERY_KEY)?.title).toBe("Grand Mercenary");
		expect(masteryStrike("pyro:6")).toBeNull();
		expect(masteryStrike("civilian:1")).toBeNull();
	});
});
