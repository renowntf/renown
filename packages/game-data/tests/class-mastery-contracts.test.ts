import { describe, expect, test } from "bun:test";

import {
	CLASS_MASTERY,
	CLASS_MASTERY_CONTRACTS,
	CONTRACTS,
	classMasterySnapshot,
	GRAND_MASTERY_KEY,
	GRAND_MASTERY_TITLE_ID,
	MASTERY_EVENT_ACTORS,
	MAX_SERVER_CONTRACTS,
	type MasteryContractState,
	masterTitleId,
	masteryNextRank,
	masteryOpenIndex,
	masteryRanksDue,
	masteryStepsOf,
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

	test("a filter has every name TF2 gives the kill", () => {
		const filter = (id: string, field: string) =>
			CLASS_MASTERY_CONTRACTS.find((c) => c.id === id)?.filters?.[field]?.split(
				"|"
			);
		// The Nostromo Napalmer, a shot through a robot, the Hitman's Heatmaker.
		expect(filter("class-mastery-pyro-2", "weapon")).toContain(
			"ai_flamethrower"
		);
		expect(filter("class-mastery-heavy-2", "weapon")).toContain(
			"player_penetration"
		);
		expect(filter("class-mastery-sniper-2", "customkill")).toEqual(["1", "51"]);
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

	test("the snapshot reads each rank's own contract", () => {
		const contracts = new Map<string, MasteryContractState>([
			// Done at the target from before it was raised: still done.
			["class-mastery-pyro-1", done(100)],
			["class-mastery-pyro-2", { completed: false, progress: 120 }],
			["class-mastery-pyro-3", done(15)],
			["class-mastery-heavy-2", done(400)],
			["class-mastery-scout-1", { completed: false, progress: 9999 }],
		]);
		const snapshot = classMasterySnapshot(contracts);
		// Rank III done early under the old rules is kept; Rank II counts now.
		expect(snapshot.pyro?.rank).toBe(2);
		expect(snapshot.pyro?.progress).toBe(120);
		expect(snapshot.pyro?.steps?.map((step) => step.done)).toEqual([
			true,
			false,
			true,
			false,
			false,
		]);
		// Rank II done early without Rank I still reads as done.
		expect(snapshot.heavy?.rank).toBe(1);
		expect(snapshot.heavy?.progress).toBe(0);
		// Progress is capped at the goal.
		expect(snapshot.scout?.rank).toBe(0);
		expect(snapshot.scout?.progress).toBe(750);
		expect(snapshot.soldier).toBeUndefined();
		expect(snapshot.pyro?.steps && masteryOpenIndex(snapshot.pyro.steps)).toBe(
			1
		);
	});

	test("ranks are struck in order, one per class at a time", () => {
		const contracts = new Map<string, MasteryContractState>([
			["class-mastery-pyro-1", done(100)],
			["class-mastery-pyro-2", done(300)],
			["class-mastery-pyro-3", done(15)],
			["class-mastery-heavy-2", done(400)],
		]);
		const snapshot = classMasterySnapshot(contracts);
		// Rank I first; Rank II waits for the next call even though it is done.
		const first = masteryRanksDue(snapshot, new Set());
		expect(first).toEqual(["pyro:1"]);
		// Heavy Rank II waits for Rank I.
		expect(first).not.toContain("heavy:2");
		const held = new Set(first);
		expect(masteryRanksDue(snapshot, held)).toEqual(["pyro:2"]);
		held.add("pyro:2");
		expect(masteryRanksDue(snapshot, held)).toEqual(["pyro:3"]);
		held.add("pyro:3");
		expect(masteryRanksDue(snapshot, held)).toEqual([]);
		expect(masteryNextRank("pyro", held)).toBe(4);
	});

	test("a rank held early is kept and skipped when the ranks below catch up", () => {
		// Struck out of order before ranks went in order: Medic III alone.
		const held = new Set(["medic:3"]);
		expect(masteryNextRank("medic", held)).toBe(1);
		const contracts = new Map<string, MasteryContractState>([
			["class-mastery-medic-1", done(5000)],
			["class-mastery-medic-2", done(25)],
			["class-mastery-medic-4", done(10)],
		]);
		const snapshot = classMasterySnapshot(contracts);
		expect(masteryRanksDue(snapshot, held)).toEqual(["medic:1"]);
		held.add("medic:1");
		expect(masteryRanksDue(snapshot, held)).toEqual(["medic:2"]);
		held.add("medic:2");
		// Rank III is held, so Rank IV is next.
		expect(masteryRanksDue(snapshot, held)).toEqual(["medic:4"]);
	});

	test("an older answer without steps still reads as ranks from Rank I", () => {
		const pyro = CLASS_MASTERY.find((entry) => entry.id === "pyro");
		expect(
			pyro && masteryStepsOf(pyro, { progress: 7, rank: 2 }).map((s) => s.done)
		).toEqual([true, true, false, false, false]);
		expect(
			pyro && masteryStepsOf(pyro, { progress: 7, rank: 2 })[2]?.progress
		).toBe(7);
	});

	test("all nine Masters give Grand Mercenary, and titles take the best rank", () => {
		const contracts = new Map<string, MasteryContractState>();
		for (const row of CLASS_MASTERY_CONTRACTS) {
			contracts.set(row.id ?? "", done());
		}
		const snapshot = classMasterySnapshot(contracts);
		const held = new Set<string>();
		for (let call = 0; call < 5; call += 1) {
			const due = masteryRanksDue(snapshot, held);
			// One rank per class per call, and no Grand Mercenary yet.
			expect(due).toHaveLength(9);
			for (const key of due) {
				held.add(key);
			}
		}
		expect(held).toHaveLength(45);
		expect(masteryRanksDue(snapshot, held)).toEqual([GRAND_MASTERY_KEY]);
		held.add(GRAND_MASTERY_KEY);
		expect(masteryRanksDue(snapshot, held)).toEqual([]);
		const titles = masteryTitles(held);
		expect(titles).toContain("Pyro Master");
		expect(titles).not.toContain("Pyro Recruit");
		expect(titles.at(-1)).toBe("Grand Mercenary");
		expect(masteryTitles(["pyro:1", "pyro:3"])).toEqual(["Pyro Veteran"]);
		expect(masterTitleId("pyro")).toBe("title-pyro-master");
		expect(GRAND_MASTERY_TITLE_ID).toBe("title-grand-mercenary");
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
