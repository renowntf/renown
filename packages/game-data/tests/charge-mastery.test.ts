import { describe, expect, test } from "bun:test";

import {
	CHARGE_MASTERY,
	CHARGE_MASTERY_CONTRACTS,
	CHARGE_MASTERY_GOALS,
	CLASS_MASTERY_CONTRACTS,
	classMasterySnapshot,
	cosmeticEarnRule,
	cosmeticItem,
	GRAND_MASTERY_KEY,
	isChargeMasteryId,
	MASTERY_RANKS,
	MASTERY_TRACKS,
	type MasteryContractState,
	masterTitleId,
	masteryRanksDue,
	masteryStrike,
	masteryTitles,
	normalizeAdminContract,
	parseMasteryContractId,
	ROBOT_CHARGE_CLASSES,
} from "../src/index";

const DONE: MasteryContractState = { completed: true, progress: 1 };

function doneAll(rows: readonly { id?: string }[]) {
	return new Map(rows.map((row) => [row.id ?? "", DONE]));
}

describe("charged robot mastery", () => {
	test("one track per charged tier, named as the tier is everywhere else", () => {
		const charged = ROBOT_CHARGE_CLASSES.filter((entry) => entry.share > 0);
		expect(CHARGE_MASTERY.map(({ id, label }) => [id, label])).toEqual(
			charged.map(({ id, label }) => [id, label])
		);
		expect(MASTERY_TRACKS).toHaveLength(12);
		expect(isChargeMasteryId("chaos")).toBe(true);
		expect(isChargeMasteryId("stock")).toBe(false);
		expect(isChargeMasteryId("pyro")).toBe(false);
	});

	test("goals rise, and Rank V asks for the same work on each tier", () => {
		const work = CHARGE_MASTERY.map(({ id }) => {
			const goals = CHARGE_MASTERY_GOALS[id];
			for (let rank = 1; rank < goals.length; rank += 1) {
				expect(goals[rank]).toBeGreaterThan(goals[rank - 1] ?? 0);
			}
			const share =
				ROBOT_CHARGE_CLASSES.find((entry) => entry.id === id)?.share ?? 0;
			// 11 in 100 robots come charged at wave 1 (renown/charge.inc).
			return goals[4] / (0.11 * (share / 100));
		});
		expect(Math.max(...work) / Math.min(...work)).toBeLessThan(1.05);
	});

	test("15 contracts that count one tier each, as any class", () => {
		expect(CHARGE_MASTERY_CONTRACTS).toHaveLength(15);
		for (const row of CHARGE_MASTERY_CONTRACTS) {
			const track = parseMasteryContractId(row.id ?? "");
			expect(row.event).toBe("renown_robot_destroyed");
			expect(row.filters).toEqual({ charge: track?.classId ?? "" });
			expect(row.description).toContain("in Expeditions");
			expect(row.displayName?.length ?? 0).toBeLessThanOrEqual(96);
			expect(normalizeAdminContract(row).id).toBe(row.id ?? "");
		}
		expect(CHARGE_MASTERY_CONTRACTS.map((row) => row.description)).toContain(
			"Destroy 2 Cursed robots in Expeditions"
		);
	});

	test("ranks are struck in order beside the classes', and pay the same", () => {
		const snapshot = classMasterySnapshot(doneAll(CHARGE_MASTERY_CONTRACTS));
		const held = new Set<string>();
		for (let rank = 1; rank <= MASTERY_RANKS.length; rank += 1) {
			const due = masteryRanksDue(snapshot, held);
			expect(due).toEqual([
				`overcharged:${rank}`,
				`megacharged:${rank}`,
				`chaos:${rank}`,
			]);
			for (const key of due) {
				held.add(key);
			}
		}
		// Three mastered tiers are no Grand Mercenary.
		expect(masteryRanksDue(snapshot, held)).toEqual([]);
		expect(masteryTitles(held)).toEqual([
			"Overcharged Master",
			"Australium Master",
			"Cursed Master",
		]);
		expect(masteryStrike("chaos:5")).toEqual({
			classId: "chaos",
			name: "Cursed mastery V",
			rank: 5,
			title: "Cursed Master",
			xp: 2000,
		});
	});

	test("Grand Mercenary needs the nine classes only", () => {
		const held = new Set(
			CLASS_MASTERY_CONTRACTS.map((row) => {
				const track = parseMasteryContractId(row.id ?? "");
				return `${track?.classId}:${track?.rank}`;
			})
		);
		expect(masteryRanksDue({}, held)).toEqual([GRAND_MASTERY_KEY]);
	});

	test("Rank V's title is in the catalog, earned by that rank", () => {
		for (const { id, label } of CHARGE_MASTERY) {
			const title = cosmeticItem(masterTitleId(id));
			expect(title?.name).toBe(`${label} Master`);
			expect(title?.kind).toBe("title");
			expect(title && cosmeticEarnRule(title)).toEqual({
				class: id,
				rank: 5,
				type: "classMastery",
			});
		}
	});
});
