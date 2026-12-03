import { describe, expect, test } from "bun:test";
import {
	communityDamage,
	communityHpAt,
	computeCommunityGoal,
} from "../src/index";
import { hours, tally, testGoal } from "./community-goals-fixtures";

describe("community goal fight", () => {
	test("before the start it is upcoming at full health", () => {
		const state = computeCommunityGoal(
			testGoal(),
			[tally(1, { robotsKilled: 50 })],
			hours(-5)
		);
		expect(state.status).toBe("upcoming");
		expect(state.hp).toBe(10_000);
		expect(state.events).toEqual([]);
		expect(state.objectives.every((entry) => entry.status === "upcoming")).toBe(
			true
		);
	});

	test("repairs never go past max health", () => {
		const state = computeCommunityGoal(testGoal(), [], hours(10));
		expect(state.status).toBe("active");
		expect(state.hp).toBe(10_000);
		expect(state.repaired).toBe(0);
		expect(state.events.map((event) => event.kind)).toEqual(["start"]);
	});

	test("damage lands, then repairs tick by the hour", () => {
		const state = computeCommunityGoal(
			testGoal(),
			[tally(1, { robotsKilled: 1000 })],
			hours(3)
		);
		expect(state.hp).toBe(9200);
		expect(state.damageDealt).toBe(1000);
		expect(state.repaired).toBe(200);
		expect(state.regenPerHour).toBe(100);
		expect(state.events.map((event) => event.kind)).toEqual([
			"repair",
			"damage",
			"start",
		]);
		expect(state.bySource.robots).toEqual({ count: 1000, damage: 1000 });
	});

	test("tallies outside the fight or after now count for nothing", () => {
		const state = computeCommunityGoal(
			testGoal({ regenPerHour: 0 }),
			[
				tally(0, { robotsKilled: 500 }),
				tally(2, { robotsKilled: 100 }),
				tally(5, { robotsKilled: 700 }),
			],
			hours(3)
		);
		expect(state.hp).toBe(9900);
	});

	test("a phase starts at its mark, with armour and repairs from the next tally", () => {
		const state = computeCommunityGoal(
			testGoal(),
			[tally(1, { robotsKilled: 6000 }), tally(2, { robotsKilled: 1000 })],
			hours(2)
		);
		// 10,000 - 6,000 = 4,000: phase two. An hour of double repairs (+200),
		// then 1,000 robots at half armour (-500).
		expect(state.phase).toBe(1);
		expect(state.hp).toBe(3700);
		expect(state.phaseHistory).toEqual([
			{ at: hours(0), phase: 0 },
			{ at: hours(1), phase: 1 },
		]);
		expect(state.regenPerHour).toBe(200);
		expect(state.events.some((event) => event.kind === "phase")).toBe(true);
	});

	test("phases never go back when the boss heals", () => {
		const state = computeCommunityGoal(
			testGoal({ regenPerHour: 1000 }),
			[tally(1, { robotsKilled: 5500 })],
			hours(20)
		);
		expect(state.hp).toBe(10_000);
		expect(state.phase).toBe(1);
	});

	test("weak points multiply a source", () => {
		const goal = testGoal();
		expect(
			communityDamage(goal, { tanksDestroyed: 3 }, { phase: 0, week: 0 }).total
		).toBe(300);
		// Phase two: half armour, tanks twice as hard.
		expect(
			communityDamage(goal, { tanksDestroyed: 3 }, { phase: 1, week: 0 }).total
		).toBe(300);
		expect(
			communityDamage(goal, { robotsKilled: 300 }, { phase: 1, week: 0 }).total
		).toBe(150);
		expect(
			communityDamage(
				goal,
				{ robotsKilled: -40, tanksDestroyed: Number.NaN },
				{ phase: 0, week: 0 }
			).total
		).toBe(0);
	});

	test("a filled order strikes the boss", () => {
		const state = computeCommunityGoal(
			testGoal({ regenPerHour: 0 }),
			[tally(1, { tanksDestroyed: 2 }), tally(5, { tanksDestroyed: 3 })],
			hours(6)
		);
		// 5 Tanks (500) and the order (1,000).
		expect(state.hp).toBe(8500);
		const order = state.objectives[0];
		expect(order?.status).toBe("done");
		expect(order?.progress).toBe(5);
		expect(order?.settledAt).toBe(hours(5));
		expect(state.events[0]?.kind).toBe("objective-done");
		expect(state.events[0]?.amount).toBe(1000);
	});

	test("a missed order heals the boss at its deadline", () => {
		const state = computeCommunityGoal(
			testGoal({ regenPerHour: 0 }),
			[tally(1, { robotsKilled: 4000, tanksDestroyed: 2 })],
			hours(49)
		);
		// 10,000 - 4,000 - 200 = 5,800, then +2,000 at hour 48.
		expect(state.hp).toBe(7800);
		expect(state.penalties).toBe(2000);
		expect(state.objectives[0]?.status).toBe("missed");
		expect(state.objectives[0]?.settledAt).toBe(hours(48));
		const missed = state.events.find(
			(event) => event.kind === "objective-missed"
		);
		expect(missed?.at).toBe(hours(48));
		expect(missed?.amount).toBe(2000);
	});

	test("counts after the deadline do not fill the order", () => {
		const state = computeCommunityGoal(
			testGoal({ regenPerHour: 0 }),
			[tally(47, { tanksDestroyed: 4 }), tally(49, { tanksDestroyed: 9 })],
			hours(50)
		);
		expect(state.objectives[0]?.status).toBe("missed");
		expect(state.objectives[0]?.progress).toBe(4);
	});

	test("a tally right on the deadline still counts", () => {
		const state = computeCommunityGoal(
			testGoal({ regenPerHour: 0 }),
			[tally(48, { tanksDestroyed: 5 })],
			hours(50)
		);
		expect(state.objectives[0]?.status).toBe("done");
	});

	test("the phase penalty multiplier scales a miss", () => {
		const state = computeCommunityGoal(
			testGoal({ regenPerHour: 0 }),
			[tally(1, { robotsKilled: 7000 })],
			hours(49)
		);
		// Phase two doubles the 2,000 penalty: 3,000 + 4,000.
		expect(state.hp).toBe(7000);
	});

	test("a penalty cannot heal past max health", () => {
		const state = computeCommunityGoal(
			testGoal({ regenPerHour: 0 }),
			[tally(1, { robotsKilled: 500 })],
			hours(49)
		);
		expect(state.hp).toBe(10_000);
		expect(state.penalties).toBe(500);
	});

	test("down is down: later tallies and deadlines change nothing", () => {
		const state = computeCommunityGoal(
			testGoal(),
			[
				tally(1, { robotsKilled: 4000 }),
				tally(2, { robotsKilled: 20_000 }),
				tally(3, { robotsKilled: 50 }),
			],
			hours(60)
		);
		expect(state.status).toBe("defeated");
		expect(state.hp).toBe(0);
		expect(state.defeatedAt).toBe(hours(2));
		expect(state.regenPerHour).toBe(0);
		expect(state.events[0]?.kind).toBe("defeated");
		expect(state.objectives[0]?.status).toBe("void");
		// Overkill is not counted.
		expect(state.damageDealt).toBe(10_000 + 100);
	});

	test("an order's strike can finish the boss", () => {
		const state = computeCommunityGoal(
			testGoal({ regenPerHour: 0 }),
			[
				tally(1, { robotsKilled: 6000 }),
				tally(2, { robotsKilled: 5000, tanksDestroyed: 5 }),
			],
			hours(3)
		);
		// 6,000 at full armour; then 5,000 robots and 5 Tanks at half armour
		// with Tanks doubled (2,500 + 500), and the order's 1,000.
		expect(state.status).toBe("defeated");
		expect(state.events[0]?.kind).toBe("defeated");
		expect(state.events[1]?.kind).toBe("objective-done");
	});

	test("time out with health left: it got away", () => {
		const state = computeCommunityGoal(
			testGoal({ regenPerHour: 0 }),
			[tally(1, { robotsKilled: 4000 })],
			"2026-12-09T00:00:00.000Z"
		);
		expect(state.status).toBe("escaped");
		expect(state.events[0]?.kind).toBe("escaped");
		expect(state.events[0]?.at).toBe("2026-12-08T00:00:00.000Z");
		expect(state.regenPerHour).toBe(0);
	});

	test("repairs show once a day in the log", () => {
		const state = computeCommunityGoal(
			testGoal({ regenPerHour: 10 }),
			[tally(1, { robotsKilled: 5000 })],
			hours(60),
			{ eventLimit: 100 }
		);
		const repairs = state.events.filter((event) => event.kind === "repair");
		// Midnight on day 2 and day 3, and the part day up to now.
		expect(repairs.map((event) => event.at)).toEqual([
			hours(60),
			hours(48),
			hours(24),
		]);
		expect(repairs.reduce((sum, event) => sum + event.amount, 0)).toBe(
			state.repaired
		);
	});

	test("the log is newest first and capped", () => {
		const tallies = Array.from({ length: 30 }, (_, index) =>
			tally(index + 1, { robotsKilled: 10 })
		);
		const state = computeCommunityGoal(
			testGoal({ regenPerHour: 0 }),
			tallies,
			hours(40),
			{
				eventLimit: 5,
			}
		);
		expect(state.events).toHaveLength(5);
		expect(state.events[0]?.at).toBe(hours(30));
	});

	test("the same tallies and now always give the same answer", () => {
		const tallies = [
			tally(3, { robotsKilled: 333 }),
			tally(1, { robotsKilled: 111 }),
		];
		const a = computeCommunityGoal(testGoal(), tallies, hours(9));
		const b = computeCommunityGoal(
			testGoal(),
			[...tallies].reverse(),
			hours(9)
		);
		expect(a).toEqual(b);
	});

	test("hp between answers keeps repairing, up to max", () => {
		const goal = testGoal();
		const state = computeCommunityGoal(
			goal,
			[tally(1, { robotsKilled: 3000 })],
			hours(1)
		);
		expect(communityHpAt(goal, state, hours(4))).toBe(7300);
		expect(communityHpAt(goal, state, hours(100))).toBe(10_000);
	});
});
