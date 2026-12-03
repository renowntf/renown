// The wild mechanics of community goals: exposed components and the resistant class. Helpers are in
// community-goals-wild-fixtures.ts.

import { describe, expect, test } from "bun:test";
import {
	COMMUNITY_CLASSES,
	type CommunityComponent,
	type CommunityGoalEvent,
	communityDamage,
	computeCommunityGoal,
	describeCommunityEvent,
	planCommunityGoal,
} from "../src/index";
import {
	END,
	FLAT,
	bare,
	hours,
	kinds,
	tally,
} from "./community-goals-wild-fixtures";

describe("exposed components", () => {
	const POOL: readonly CommunityComponent[] = [
		{
			bonus: 800,
			goal: 3,
			id: "treads",
			name: "Left Tread",
			stat: "bombResets",
		},
		{
			bonus: 600,
			goal: 10,
			id: "boiler",
			name: "Boiler",
			stat: "wavesCleared",
		},
		{ bonus: 400, goal: 4, id: "bay", name: "Bomb Bay", stat: "revives" },
	];
	// Half armour: the part's bonus lands past it.
	const goal = bare({
		components: { pool: POOL },
		phases: [{ ...FLAT, armor: 0.5 }],
	});

	test("one a day by the seed, never the same two days running", () => {
		const plan = planCommunityGoal(goal);
		expect(plan.components).toHaveLength(7);
		for (const [day, id] of plan.components.entries()) {
			expect(POOL.map((part) => part.id)).toContain(id);
			if (day > 0) {
				expect(id).not.toBe(plan.components[day - 1]);
			}
		}
		expect(
			planCommunityGoal(bare({ components: { pool: POOL } })).components
		).toEqual(plan.components);
	});

	test("breaking it deals its bonus past armour, once", () => {
		const plan = planCommunityGoal(goal);
		const part = POOL.find(
			(entry) => entry.id === plan.components[0]
		) as CommunityComponent;
		const state = computeCommunityGoal(
			goal,
			[
				tally(1, { [part.stat]: part.goal - 1 }),
				tally(2, { [part.stat]: 1 }),
				tally(3, { [part.stat]: part.goal }),
			],
			hours(4)
		);
		expect(state.hp).toBe(10_000 - part.bonus);
		const broken = state.events.filter(
			(event) => event.kind === "component-broken"
		);
		expect(broken).toEqual([
			{
				amount: part.bonus,
				at: hours(2),
				componentId: part.id,
				hp: 10_000 - part.bonus,
				kind: "component-broken",
			},
		]);
		expect(state.component).toMatchObject({
			bonus: part.bonus,
			brokenAt: hours(2),
			endsAt: hours(24),
			id: part.id,
			progress: part.goal,
		});
	});

	test("missing it costs nothing, and the next day brings a new one", () => {
		const plan = planCommunityGoal(goal);
		const part = POOL.find(
			(entry) => entry.id === plan.components[0]
		) as CommunityComponent;
		const state = computeCommunityGoal(
			goal,
			[tally(1, { [part.stat]: part.goal - 1 })],
			hours(25)
		);
		expect(state.hp).toBe(10_000);
		expect(state.component).toMatchObject({
			brokenAt: null,
			id: plan.components[1],
			progress: 0,
		});
		const end = computeCommunityGoal(goal, [], END);
		expect(end.hp).toBe(10_000);
		expect(kinds(end.events)).toEqual(["escaped", "start"]);
	});
});

describe("resistant class", () => {
	const classes = ["scout", "soldier", "pyro"];
	const goal = bare({
		classResistance: { classes, multiplier: 0.5 },
		classWeakPoint: { classes, multiplier: 1.5 },
	});

	test("never the day's weak class", () => {
		const plan = planCommunityGoal(goal);
		expect(plan.resistClasses).toHaveLength(7);
		for (const [day, cls] of plan.resistClasses.entries()) {
			expect(classes).toContain(cls);
			expect(cls).not.toBe(plan.weakClasses[day]);
		}
		const long = bare({
			classResistance: { classes: COMMUNITY_CLASSES, multiplier: 0.75 },
			classWeakPoint: { classes: COMMUNITY_CLASSES, multiplier: 1.5 },
			endsAt: "2027-01-05T00:00:00.000Z",
		});
		const longPlan = planCommunityGoal(long);
		expect(longPlan.resistClasses).toHaveLength(35);
		for (const [day, cls] of longPlan.resistClasses.entries()) {
			expect(cls).not.toBe(longPlan.weakClasses[day]);
			expect(cls).not.toBe("");
		}
	});

	test("its counts deal multiplier times; the weak class still adds", () => {
		const plan = planCommunityGoal(goal);
		const resist = plan.resistClasses[0] as string;
		const weak = plan.weakClasses[0] as string;
		const counts = {
			robotsKilled: 100,
			[`robotsKilled~${resist}`]: 40,
			[`robotsKilled~${weak}`]: 20,
		};
		const hit = communityDamage(goal, counts, { day: 0, phase: 0, week: 0 });
		expect(hit.resisted).toBe(20);
		expect(hit.total).toBe(100 - 20 + 10);
		expect(hit.hits).toEqual([
			{ count: 100, damage: 80, sourceId: "robots" },
			{ count: 20, damage: 10, sourceId: `class:${weak}` },
		]);
		const state = computeCommunityGoal(goal, [tally(1, counts)], hours(2));
		expect(state.hp).toBe(9910);
		expect(state.resistClass).toBe(resist);
		expect(state.events[0]).toMatchObject({
			resistClass: resist,
			resisted: 20,
		});
		const line = describeCommunityEvent(
			goal,
			state.events[0] as CommunityGoalEvent
		);
		expect(line).toContain(`resisted: -20.`);
	});

	test("a multiplier of 0 takes all of it", () => {
		const alone = bare({
			classResistance: { classes: ["heavy"], multiplier: 0 },
		});
		expect(
			planCommunityGoal(alone).resistClasses.every((cls) => cls === "heavy")
		).toBe(true);
		const hit = communityDamage(
			alone,
			{ robotsKilled: 100, "robotsKilled~heavy": 100 },
			{ day: 3, phase: 0, week: 0 }
		);
		expect(hit.total).toBe(0);
		expect(hit.resisted).toBe(100);
	});
});

/** Every wild part at once, in a good definition. */
