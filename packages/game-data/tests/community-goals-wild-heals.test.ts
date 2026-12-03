// The wild mechanics of community goals: Second Wind and the idle counterattack. Helpers are in
// community-goals-wild-fixtures.ts.

import { describe, expect, test } from "bun:test";
import { computeCommunityGoal } from "../src/index";
import {
	END,
	FLAT,
	bare,
	hours,
	kinds,
	tally,
	testGoal,
} from "./community-goals-wild-fixtures";

describe("Second Wind", () => {
	const wind = { below: 0.2, healTo: 0.5 };

	test("once, at its mark, it heals up to healTo", () => {
		const goal = bare({ secondWind: wind });
		const state = computeCommunityGoal(
			goal,
			[tally(1, { tanksDestroyed: 85 }), tally(2, { tanksDestroyed: 40 })],
			hours(2)
		);
		const heal = state.events.find((event) => event.kind === "second-wind");
		expect(heal).toMatchObject({ amount: 3500, at: hours(1), hp: 5000 });
		expect(state.hp).toBe(1000);
		expect(state.secondWind).toEqual({
			at: hours(1),
			below: 0.2,
			healTo: 0.5,
			healed: 3500,
			name: "Second Wind",
			orderId: null,
			status: "used",
		});
		const armed = computeCommunityGoal(goal, [], hours(1));
		expect(armed.secondWind?.status).toBe("armed");
	});

	test("a killing hit sets it off too", () => {
		const goal = bare({ secondWind: wind });
		const state = computeCommunityGoal(
			goal,
			[tally(1, { tanksDestroyed: 120 })],
			hours(2)
		);
		expect(state.status).toBe("active");
		expect(state.hp).toBe(5000);
		expect(state.defeatedAt).toBeNull();
		expect(state.overkill).toBe(0);
		expect(state.secondWind?.healed).toBe(5000);
		const done = computeCommunityGoal(
			goal,
			[tally(1, { tanksDestroyed: 120 }), tally(2, { tanksDestroyed: 60 })],
			hours(2)
		);
		expect(done.status).toBe("defeated");
		expect(done.overkill).toBe(1000);
	});

	test("filling the pinned order first pulls the plug", () => {
		const goal = testGoal({
			phases: [FLAT],
			regenPerHour: 0,
			secondWind: { ...wind, orderId: "tanks" },
		});
		const state = computeCommunityGoal(
			goal,
			[
				tally(1, { tanksDestroyed: 5 }),
				tally(2, { tanksDestroyed: 80 }),
				tally(3, { tanksDestroyed: 5 }),
			],
			hours(3)
		);
		expect(state.status).toBe("defeated");
		expect(state.secondWind).toMatchObject({
			at: hours(2),
			status: "stopped",
			healed: 0,
		});
		const stopped = state.events.find(
			(event) => event.kind === "second-wind-stopped"
		);
		expect(stopped).toMatchObject({ at: hours(2), objectiveKey: "tanks:0" });
		expect(kinds(state.events)).not.toContain("second-wind");
	});

	test("an order the same tally fills comes too late", () => {
		const goal = testGoal({
			phases: [FLAT],
			regenPerHour: 0,
			secondWind: { ...wind, orderId: "tanks" },
		});
		const state = computeCommunityGoal(
			goal,
			[tally(1, { tanksDestroyed: 4 }), tally(2, { tanksDestroyed: 90 })],
			hours(2)
		);
		// The hit comes before the order: 600 HP sets it off (to 5,000), then
		// the order lands for 1,000.
		expect(state.secondWind?.status).toBe("used");
		expect(state.hp).toBe(4000);
	});
});

describe("idle counterattack", () => {
	const counterattack = { heal: 500, minDamage: 1000 };

	test("a quiet UTC day ends with a repair at midnight, never on the last day", () => {
		const goal = bare({ counterattack });
		const state = computeCommunityGoal(
			goal,
			[tally(1, { tanksDestroyed: 50 })],
			END
		);
		// Day 1 dealt 5,000; days 2 to 6 were quiet; day 7 ends with the fight.
		expect(state.status).toBe("escaped");
		expect(state.hp).toBe(5000 + 5 * 500);
		const counters = state.events
			.filter((event) => event.kind === "counterattack")
			.reverse();
		expect(counters.map((event) => event.at)).toEqual([
			hours(48),
			hours(72),
			hours(96),
			hours(120),
			hours(144),
		]);
		expect(counters[0]).toMatchObject({ amount: 500, dayDamage: 0 });
		expect(state.counterattack).toEqual({
			count: 5,
			heal: 500,
			healed: 2500,
			minDamage: 1000,
			name: "Gray Mann counterattacks",
			today: 0,
		});
	});

	test("a day that deals minDamage is safe", () => {
		const goal = bare({ counterattack });
		const state = computeCommunityGoal(
			goal,
			[tally(1, { tanksDestroyed: 50 }), tally(30, { tanksDestroyed: 10 })],
			END
		);
		expect(state.counterattack?.count).toBe(4);
		expect(state.hp).toBe(10_000 - 5000 - 1000 + 4 * 500);
		const today = computeCommunityGoal(
			goal,
			[tally(30, { tanksDestroyed: 3 })],
			hours(31)
		);
		expect(today.counterattack?.today).toBe(300);
	});

	test("at full health it repairs nothing, but still counts", () => {
		const goal = bare({ counterattack });
		const state = computeCommunityGoal(goal, [], hours(25));
		expect(state.hp).toBe(10_000);
		expect(state.events[0]).toMatchObject({ amount: 0, kind: "counterattack" });
		expect(state.counterattack?.count).toBe(1);
	});

	test("a day the fight covers in part needs only its part", () => {
		const goal = bare({
			counterattack,
			endsAt: "2026-12-08T00:00:00.000Z",
			startsAt: "2026-12-01T12:00:00.000Z",
		});
		const now = "2026-12-02T01:00:00.000Z";
		const hit = (tanks: number) =>
			computeCommunityGoal(
				goal,
				[{ at: "2026-12-01T13:00:00.000Z", counts: { tanksDestroyed: tanks } }],
				now
			);
		// Half a day: 500 of the 1,000 is enough.
		expect(hit(5).counterattack?.count).toBe(0);
		expect(hit(4).counterattack?.count).toBe(1);
		expect(hit(4).events[0]).toMatchObject({
			at: "2026-12-02T00:00:00.000Z",
			dayDamage: 400,
			kind: "counterattack",
		});
	});

	test("a fight that ends mid-day has no midnight on its last day", () => {
		const goal = bare({ counterattack, endsAt: "2026-12-07T12:00:00.000Z" });
		const state = computeCommunityGoal(goal, [], goal.endsAt);
		expect(state.counterattack?.count).toBe(6);
		expect(
			state.events
				.filter((event) => event.kind === "counterattack")
				.map((event) => event.at)
		).not.toContain("2026-12-08T00:00:00.000Z");
	});
});
