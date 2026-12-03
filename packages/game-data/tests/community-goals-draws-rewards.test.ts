// Community goals: draws, mercs and rewards, words and defaults. Helpers are in community-goals-fixtures.ts.

import { describe, expect, test } from "bun:test";
import {
	COMMUNITY_HOUR_MS,
	type CommunityTally,
	DEFAULT_COMMUNITY_GOALS,
	MVM_MISSIONS,
	MVM_ROBOTS,
	SMISSMAS_SEASON_GOAL,
	SMISSMAS_WEEKLY_GOALS,
	communityContribution,
	communityCounterKey,
	communityDamage,
	communityGoalsAt,
	communityRewards,
	communityRotation,
	computeCommunityGoal,
	describeCommunityEvent,
	planCommunityGoal,
	validateCommunityGoal,
} from "../src/index";
import { hours, tally, testGoal } from "./community-goals-fixtures";

describe("community goal draws", () => {
	test("rotation never repeats a pick the next week when it can help it", () => {
		const pool = ["a", "b", "c", "d", "e", "f"];
		const weeks = communityRotation(pool, 2, "seed", 12);
		expect(weeks).toEqual(communityRotation(pool, 2, "seed", 12));
		for (let week = 1; week < weeks.length; week++) {
			const overlap = (weeks[week] ?? []).filter((pick) =>
				(weeks[week - 1] ?? []).includes(pick)
			);
			expect(overlap).toEqual([]);
		}
		expect(communityRotation(pool, 2, "other", 12)).not.toEqual(weeks);
		expect(communityRotation(["a"], 3, "seed", 2)).toEqual([["a"], ["a"]]);
	});

	test("the season's orders change every week", () => {
		const plan = planCommunityGoal(SMISSMAS_SEASON_GOAL);
		expect(plan.weeks).toBe(5);
		const byWeek = Array.from({ length: plan.weeks }, (_, week) =>
			plan.objectives.filter(
				(entry) => entry.week === week && entry.kind === "order"
			)
		);
		for (const [week, orders] of byWeek.entries()) {
			expect(orders).toHaveLength(2);
			const before = byWeek[week - 1] ?? [];
			for (const order of orders) {
				expect(
					before.some((entry) => entry.templateId === order.templateId)
				).toBe(false);
			}
		}
		// Every order's title is filled in and its deadline sits in its week.
		for (const order of plan.objectives) {
			expect(order.title).not.toContain("{");
			const opens = Date.parse(order.opensAt);
			const due = Date.parse(order.dueAt);
			expect(due).toBeGreaterThan(opens);
			expect(due - opens).toBeLessThanOrEqual(7 * 24 * COMMUNITY_HOUR_MS);
		}
	});

	test("a mission order names a real mission", () => {
		const plan = planCommunityGoal(SMISSMAS_SEASON_GOAL);
		const withMission = plan.objectives.filter((entry) => entry.missionId);
		expect(withMission.length).toBeGreaterThan(0);
		for (const order of withMission) {
			const mission = MVM_MISSIONS.find(
				(entry) => entry.id === order.missionId
			);
			expect(mission).toBeDefined();
			expect(order.title).toContain(mission?.name ?? "?");
		}
	});

	test("featured missions only count in their week", () => {
		const goal = SMISSMAS_SEASON_GOAL;
		const plan = planCommunityGoal(goal);
		const [first] = plan.featured.featured?.[0] ?? [];
		expect(first).toBeDefined();
		const key = communityCounterKey("missionsCompleted", first);
		const hit = communityDamage(
			goal,
			{ [key]: 2 },
			{ phase: 0, week: 0 },
			plan
		);
		expect(hit.total).toBe(6000);
		const otherWeek = plan.featured.featured?.[1] ?? [];
		if (!otherWeek.includes(first ?? "")) {
			expect(
				communityDamage(goal, { [key]: 2 }, { phase: 0, week: 1 }, plan).total
			).toBe(0);
		}
	});
});

describe("community goal mercs and rewards", () => {
	test("a merc's damage uses the phase each tally fell in", () => {
		const goal = testGoal({ regenPerHour: 0 });
		const state = computeCommunityGoal(
			goal,
			[tally(1, { robotsKilled: 6000 }), tally(2, { robotsKilled: 1000 })],
			hours(3)
		);
		const mine = communityContribution(goal, state, [
			tally(1, { robotsKilled: 600 }),
			tally(2, { robotsKilled: 100, tanksDestroyed: 1 }),
			tally(9, { robotsKilled: 999 }),
		]);
		// 600 at full armour, then 100 robots (50) and a doubled Tank (100).
		expect(mine.damage).toBe(750);
		expect(mine.bySource.tanks).toEqual({ count: 1, damage: 100 });
	});

	test("rewards follow the fight", () => {
		const goal = testGoal();
		const me = { damage: 800, rank: 2 };
		const running = communityRewards(goal, { status: "active" }, me);
		expect(running.map((entry) => entry.status)).toEqual([
			"pending",
			"pending",
			"pending",
		]);
		const won = communityRewards(goal, { status: "defeated" }, me);
		expect(won.map((entry) => entry.status)).toEqual([
			"earned",
			"earned",
			"earned",
		]);
		const lost = communityRewards(goal, { status: "escaped" }, me);
		expect(lost.map((entry) => entry.status)).toEqual([
			"earned",
			"missed",
			"missed",
		]);
		const small = communityRewards(
			goal,
			{ status: "active" },
			{ damage: 10, rank: 40 }
		);
		expect(small.map((entry) => entry.status)).toEqual([
			"pending",
			"locked",
			"locked",
		]);
		const visitor = communityRewards(goal, { status: "active" }, null);
		expect(visitor.every((entry) => entry.status === "locked")).toBe(true);
		const idle = communityRewards(
			goal,
			{ status: "defeated" },
			{ damage: 0, rank: null }
		);
		expect(idle.every((entry) => entry.status === "missed")).toBe(true);
	});
});

describe("community goal words", () => {
	test("the feed reads in plain words", () => {
		const goal = SMISSMAS_SEASON_GOAL;
		const line = describeCommunityEvent(goal, {
			amount: 18_060,
			at: hours(1),
			hits: [
				{ count: 1204, damage: 6020, sourceId: "robots" },
				{ count: 6, damage: 9000, sourceId: "missions" },
				{ count: 2, damage: 500, sourceId: "tanks" },
			],
			hp: 900_000,
			kind: "damage",
		});
		expect(line).toBe(
			"The community cleared 6 missions and destroyed 1,204 robots: 18,060 damage."
		);
		expect(
			describeCommunityEvent(
				goal,
				{
					amount: 50_000,
					at: hours(2),
					hp: 1,
					kind: "objective-missed",
					objectiveKey: "k",
				},
				[{ key: "k", kind: "order", title: "Clear Doe's Doom 25 times" }]
			)
		).toBe(
			"Order missed: Clear Doe's Doom 25 times. Coal in every stocking: Saint Nickel repaired 50,000 HP."
		);
		expect(
			describeCommunityEvent(goal, {
				amount: 1200,
				at: hours(3),
				hp: 1,
				kind: "repair",
			})
		).toBe("Workshop elves repaired 1,200 HP.");
	});

	test("no em dashes in anything a merc reads", () => {
		for (const goal of DEFAULT_COMMUNITY_GOALS) {
			const text = JSON.stringify(goal);
			expect(text).not.toContain("—");
			expect(text).not.toContain("–");
		}
	});
});

describe("community goal defaults", () => {
	const robotIds = MVM_ROBOTS.map((robot) => robot.id);
	const missionIds = MVM_MISSIONS.map((mission) => mission.id);

	test("every default goal is valid", () => {
		for (const goal of DEFAULT_COMMUNITY_GOALS) {
			expect(validateCommunityGoal(goal, { missionIds, robotIds })).toEqual([]);
		}
	});

	test("the checks catch a broken goal", () => {
		const broken = testGoal({
			boss: { ...testGoal().boss, robotId: "nobody" },
			endsAt: "2026-11-01T00:00:00.000Z",
			maxHp: 0,
			phases: [
				{ armor: 1, at: 0.9, line: "", name: "", regenMultiplier: 1 },
				{
					armor: 2,
					at: 0.95,
					line: "",
					name: "",
					regenMultiplier: 1,
					weakPoints: { ghosts: 2 },
				},
			],
		});
		const problems = validateCommunityGoal(broken, { missionIds, robotIds });
		expect(problems).toContain("boss: no robot nobody");
		expect(problems).toContain("endsAt must be after startsAt");
		expect(problems).toContain("maxHp must be above 0");
		expect(problems).toContain("the first phase must start at 1 (full health)");
		expect(problems).toContain("phase 2: at must be below the phase before");
		expect(problems).toContain("phase 2: armor must be above 0, at most 1");
		expect(problems).toContain("phase 2: weak point on no source ghosts");
	});

	test("the season boss is a million HP over Smissmas, with a weekly boss every week", () => {
		expect(SMISSMAS_SEASON_GOAL.maxHp).toBe(1_000_000);
		expect(SMISSMAS_SEASON_GOAL.phases.map((phase) => phase.at)).toEqual([
			1, 0.75, 0.5, 0.25,
		]);
		expect(SMISSMAS_WEEKLY_GOALS).toHaveLength(5);
		expect(SMISSMAS_WEEKLY_GOALS[0]?.startsAt).toBe(
			SMISSMAS_SEASON_GOAL.startsAt
		);
		expect(SMISSMAS_WEEKLY_GOALS.at(-1)?.endsAt).toBe(
			SMISSMAS_SEASON_GOAL.endsAt
		);
		for (const [index, goal] of SMISSMAS_WEEKLY_GOALS.entries()) {
			expect(goal.maxHp).toBe(150_000);
			expect(new Date(goal.startsAt).getUTCDay()).toBe(2);
			const next = SMISSMAS_WEEKLY_GOALS[index + 1];
			if (next) {
				expect(next.startsAt).toBe(goal.endsAt);
			}
		}
		expect(new Set(DEFAULT_COMMUNITY_GOALS.map((goal) => goal.id)).size).toBe(
			DEFAULT_COMMUNITY_GOALS.length
		);
		expect(
			new Set(SMISSMAS_WEEKLY_GOALS.map((goal) => goal.boss.name)).size
		).toBe(5);
	});

	test("which goals are on", () => {
		const before = communityGoalsAt(
			DEFAULT_COMMUNITY_GOALS,
			"2026-11-29T12:00:00.000Z"
		);
		expect(before.season?.id).toBe("smissmas-2026-saint-nickel");
		expect(before.weekly?.id).toBe("smissmas-2026-week-1");
		const mid = communityGoalsAt(
			DEFAULT_COMMUNITY_GOALS,
			"2026-12-10T12:00:00.000Z"
		);
		expect(mid.weekly?.id).toBe("smissmas-2026-week-2");
		const after = communityGoalsAt(
			DEFAULT_COMMUNITY_GOALS,
			"2027-02-01T00:00:00.000Z"
		);
		expect(after).toEqual({ season: null, weekly: null });
		const off = communityGoalsAt(
			DEFAULT_COMMUNITY_GOALS.map((goal) => ({ ...goal, enabled: false })),
			"2026-12-10T12:00:00.000Z"
		);
		expect(off).toEqual({ season: null, weekly: null });
	});

	test("a busy season can bring Saint Nickel down", () => {
		// About 60 missions a week, every order filled: down before the end.
		const goal = SMISSMAS_SEASON_GOAL;
		const plan = planCommunityGoal(goal);
		const tallies: CommunityTally[] = [];
		for (let h = 6; h < 5 * 7 * 24; h += 6) {
			const week = Math.floor(h / (7 * 24));
			const counts: Record<string, number> = {
				giantsKilled: 18,
				missionsCompleted: 2,
				robotsKilled: 800,
				tanksDestroyed: 4,
				wavesCleared: 12,
			};
			for (const order of plan.objectives.filter(
				(entry) => entry.week === week
			)) {
				const key = communityCounterKey(order.stat, order.missionId);
				counts[key] = (counts[key] ?? 0) + Math.ceil(order.goal / 12);
			}
			tallies.push(tally(h, counts));
		}
		const state = computeCommunityGoal(goal, tallies, goal.endsAt);
		expect(state.status).toBe("defeated");
		expect(state.phase).toBe(3);
	});
});

/** The test boss with no orders, so only the mechanic under test moves HP. */
