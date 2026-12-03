// The wild mechanics of community goals: ÜberCharge and the healer escort. Helpers are in
// community-goals-wild-fixtures.ts.

import { describe, expect, test } from "bun:test";
import {
	COMMUNITY_DAY_MS,
	type CommunityEscort,
	type CommunityPhase,
	communityCritAt,
	communityDamage,
	computeCommunityGoal,
	describeCommunityEvent,
	planCommunityGoal,
} from "../src/index";
import {
	END,
	FLAT,
	H,
	START,
	bare,
	hours,
	iso,
	kinds,
	laterWindow,
	tally,
	tallyAt,
	testGoal,
} from "./community-goals-wild-fixtures";

describe("ÜberCharge", () => {
	const uber = {
		goal: 5,
		hours: 3,
		label: "Revive 5 teammates",
		perWeek: 2,
		stat: "revives" as const,
	};

	test("hits inside a window do nothing", () => {
		const goal = bare({ uber });
		const plan = planCommunityGoal(goal);
		expect(plan.uberWindows).toHaveLength(2);
		const window = laterWindow(plan.uberWindows);
		const state = computeCommunityGoal(
			goal,
			[tallyAt(window.start + H, { robotsKilled: 100 })],
			window.start + 2 * H
		);
		expect(state.hp).toBe(10_000);
		expect(state.damageDealt).toBe(0);
		expect(state.bySource).toEqual({});
		expect(state.events[0]).toMatchObject({
			amount: 0,
			blocked: 100,
			kind: "damage",
		});
		expect(state.uber?.active).toEqual({
			endsAt: iso(window.end),
			goal: 5,
			progress: 0,
			startsAt: iso(window.start),
		});
		const charged = state.events.find((event) => event.kind === "uber");
		expect(charged).toMatchObject({
			at: iso(window.start),
			until: iso(window.end),
		});
		// Outside a window the same hit lands.
		const after = computeCommunityGoal(
			goal,
			[tallyAt(window.end + H, { robotsKilled: 100 })],
			window.end + H
		);
		expect(after.hp).toBe(9900);
	});

	test("enough of its stat pops it early, and the popping tally lands", () => {
		const goal = bare({ uber });
		const window = laterWindow(planCommunityGoal(goal).uberWindows);
		const state = computeCommunityGoal(
			goal,
			[
				tallyAt(window.start + H, { revives: 3, robotsKilled: 100 }),
				tallyAt(window.start + 2 * H, { revives: 2, robotsKilled: 100 }),
				tallyAt(window.start + 3 * H, { robotsKilled: 100 }),
			],
			window.end + H
		);
		expect(state.hp).toBe(9800);
		const popped = state.events.filter((event) => event.kind === "uber-popped");
		expect(popped.map((event) => event.at)).toEqual([
			iso(window.start + 2 * H),
		]);
		expect(kinds(state.events)).not.toContain("uber-faded");
		const mine = state.uber?.windows.find(
			(entry) => entry.startsAt === iso(window.start)
		);
		expect(mine).toMatchObject({
			poppedAt: iso(window.start + 2 * H),
			progress: 5,
		});
		expect(state.uber?.active).toBeNull();
	});

	test("left alone it fades at the end of its window", () => {
		const goal = bare({ uber });
		const window = laterWindow(planCommunityGoal(goal).uberWindows);
		const state = computeCommunityGoal(goal, [], window.end + H);
		const faded = state.events.find((event) => event.kind === "uber-faded");
		expect(faded?.at).toBe(iso(window.end));
		const mine = state.uber?.windows.find(
			(entry) => entry.startsAt === iso(window.start)
		);
		expect(mine?.poppedAt).toBeNull();
	});

	test("with a class set, only runs as that class pop it", () => {
		const goal = bare({ uber: { ...uber, class: "medic" } });
		const window = laterWindow(planCommunityGoal(goal).uberWindows);
		const state = computeCommunityGoal(
			goal,
			[
				tallyAt(window.start + H, { revives: 10, robotsKilled: 100 }),
				tallyAt(window.start + 2 * H, {
					"revives~medic": 5,
					robotsKilled: 100,
				}),
			],
			window.start + 2 * H
		);
		expect(state.hp).toBe(9900);
		expect(state.events.find((event) => event.kind === "uber-popped")?.at).toBe(
			iso(window.start + 2 * H)
		);
	});

	test("it never falls on a Crit Hour, nor touches one", () => {
		const goal = bare({
			critHours: { hours: 3, multiplier: 2, perWeek: 10 },
			uber: { ...uber, perWeek: 10 },
		});
		const plan = planCommunityGoal(goal);
		expect(plan.uberWindows.length).toBeGreaterThan(0);
		for (const shield of plan.uberWindows) {
			const s = Date.parse(shield.startsAt);
			const e = Date.parse(shield.endsAt);
			for (const window of plan.critWindows) {
				const cs = Date.parse(window.startsAt);
				const ce = Date.parse(window.endsAt);
				expect(e + H <= cs || ce + H <= s).toBe(true);
			}
			for (let t = s + H; t <= e; t += H) {
				expect(communityCritAt(goal, t)).toBe(1);
			}
		}
	});

	test("orders and components still hit through it", () => {
		const goal = testGoal({
			components: {
				pool: [
					{
						bonus: 700,
						goal: 2,
						id: "core",
						name: "Power Core",
						stat: "bombResets",
					},
				],
			},
			objectives: {
				perWeek: 0,
				pinned: [
					{
						damageOnDone: 1000,
						dueAfterHours: 168,
						goal: 5,
						healOnMiss: 0,
						id: "tanks",
						stat: "tanksDestroyed",
						title: "Destroy {goal} Tanks",
					},
				],
				pool: [],
			},
			phases: [FLAT],
			regenPerHour: 0,
			uber,
		});
		const window = laterWindow(planCommunityGoal(goal).uberWindows);
		const state = computeCommunityGoal(
			goal,
			[
				tallyAt(window.start + H, {
					bombResets: 2,
					robotsKilled: 100,
					tanksDestroyed: 5,
				}),
			],
			window.start + H
		);
		// The 600 from robots and Tanks is soaked; the order and the part land.
		expect(state.hp).toBe(10_000 - 1000 - 700);
		expect(state.damageDealt).toBe(1700);
		expect(state.events.find((event) => event.kind === "damage")?.blocked).toBe(
			600
		);
		expect(
			state.events.find((event) => event.kind === "objective-done")?.amount
		).toBe(1000);
		expect(
			state.events.find((event) => event.kind === "component-broken")?.amount
		).toBe(700);
	});

	test("the escort's fall still hits when the tally that pops it brings it down", () => {
		const escort: CommunityEscort = {
			bonus: 900,
			healPerHour: 0,
			hp: 100,
			name: "Medic Bot Squad",
			sources: ["robots"],
		};
		const goal = bare({ phases: [{ ...FLAT, escort }], uber });
		const window = laterWindow(planCommunityGoal(goal).uberWindows);
		const state = computeCommunityGoal(
			goal,
			[
				tallyAt(window.start + H, { robotsKilled: 500 }),
				tallyAt(window.start + 2 * H, { revives: 5, robotsKilled: 150 }),
			],
			window.start + 2 * H
		);
		// The first tally is soaked (the escort too). The popping one puts 100
		// into the escort and 50 into the boss, and the fall hits for 900.
		expect(state.escort).toBeNull();
		expect(state.hp).toBe(10_000 - 50 - 900);
		expect(state.events[0]).toMatchObject({ amount: 900, kind: "escort-down" });
	});

	test("soaked damage still counts against the counterattack", () => {
		const goal = bare({ counterattack: { heal: 500, minDamage: 50 }, uber });
		const window = laterWindow(planCommunityGoal(goal).uberWindows);
		const t = window.start + H;
		const day = Math.floor((t - 1 - START) / COMMUNITY_DAY_MS);
		const state = computeCommunityGoal(
			goal,
			[tallyAt(t, { robotsKilled: 100 })],
			END
		);
		expect(state.hp).toBe(10_000);
		const counters = state.events
			.filter((event) => event.kind === "counterattack")
			.map((event) => event.at);
		// Six midnights in the week; the day the soaked hit fell in is not quiet.
		expect(counters).not.toContain(iso(START + (day + 1) * COMMUNITY_DAY_MS));
		expect(counters).toHaveLength(day < 6 ? 5 : 6);
	});
});

describe("healer escort", () => {
	const ESCORT: CommunityEscort = {
		bonus: 1000,
		healPerHour: 50,
		hp: 300,
		name: "Medic Bot Squad",
		sources: ["robots"],
	};
	const escorted = (later: Partial<CommunityPhase> = {}) =>
		bare({
			phases: [
				{ ...FLAT, escort: ESCORT },
				{
					armor: 1,
					at: 0.5,
					line: "",
					name: "Two",
					regenMultiplier: 1,
					...later,
				},
			],
		});

	test("the first phase's escort arrives with the fight", () => {
		const state = computeCommunityGoal(escorted(), [], hours(1));
		expect(state.events.slice(-2).reverse()).toEqual([
			{ amount: 0, at: hours(0), hp: 10_000, kind: "start" },
			{ amount: 0, at: hours(0), hp: 10_000, kind: "escort", phase: 0 },
		]);
		expect(state.escort).toEqual({
			healPerHour: 50,
			hp: 300,
			maxHp: 300,
			name: "Medic Bot Squad",
			phase: 0,
		});
		expect(state.regenPerHour).toBe(50);
		const before = computeCommunityGoal(escorted(), [], hours(-1));
		expect(before.escort).toBeNull();
	});

	test("its sources hit it first; the rest hits the boss; its fall is a bonus", () => {
		const goal = escorted();
		const first = computeCommunityGoal(
			goal,
			[tally(1, { robotsKilled: 200 })],
			hours(1)
		);
		expect(first.hp).toBe(10_000);
		expect(first.escort?.hp).toBe(100);
		expect(first.events[0]).toMatchObject({
			amount: 0,
			escort: 200,
			kind: "damage",
			phase: 0,
		});

		const state = computeCommunityGoal(
			goal,
			[
				tally(1, { robotsKilled: 200 }),
				tally(2, { robotsKilled: 250, tanksDestroyed: 1 }),
			],
			hours(3)
		);
		// 100 robots finish the escort; 150 robots and the Tank (100) hit the
		// boss, then the fall deals 1,000 past armour.
		expect(state.hp).toBe(10_000 - 250 - 1000);
		expect(state.escort).toBeNull();
		expect(state.escortsDown).toEqual({ "0": hours(2) });
		expect(state.regenPerHour).toBe(0);
		expect(kinds(state.events).slice(0, 2)).toEqual(["escort-down", "damage"]);
		expect(state.events[1]).toMatchObject({ amount: 250, escort: 100 });
		expect(state.events[0]).toMatchObject({ amount: 1000, phase: 0 });
	});

	test("while it stands the boss repairs healPerHour more", () => {
		const state = computeCommunityGoal(
			escorted(),
			[tally(1, { tanksDestroyed: 10 })],
			hours(3)
		);
		expect(state.hp).toBe(9000 + 2 * 50);
		expect(state.escort?.hp).toBe(300);
	});

	test("it stays into later phases", () => {
		const state = computeCommunityGoal(
			escorted(),
			[tally(1, { tanksDestroyed: 60 }), tally(2, { robotsKilled: 100 })],
			hours(2)
		);
		expect(state.phase).toBe(1);
		expect(state.escort).toMatchObject({ hp: 200, phase: 0 });
		// One hour of escort repairs, and the robots all went into the escort.
		expect(state.hp).toBe(4050);
	});

	test("a later phase that calls a new escort replaces the old one", () => {
		const goal = escorted({
			escort: {
				bonus: 500,
				healPerHour: 20,
				hp: 500,
				name: "Quick-Fix Squad",
				sources: ["tanks"],
			},
		});
		const state = computeCommunityGoal(
			goal,
			[
				tally(1, { robotsKilled: 100 }),
				tally(2, { tanksDestroyed: 60 }),
				tally(3, { robotsKilled: 100 }),
			],
			hours(3)
		);
		expect(state.escort).toEqual({
			healPerHour: 20,
			hp: 500,
			maxHp: 500,
			name: "Quick-Fix Squad",
			phase: 1,
		});
		// The old one was sent home, not destroyed: no fall, no bonus.
		expect(state.escortsDown).toEqual({});
		expect(state.events.find((event) => event.kind === "escort")).toMatchObject(
			{
				at: hours(2),
				phase: 1,
			}
		);
		// Robots are no longer the escort's: they hit the boss. One hour of the
		// new escort's repairs came first.
		expect(state.hp).toBe(4000 + 20 - 100);
		const called = state.events.find((event) => event.kind === "escort");
		if (called) {
			expect(describeCommunityEvent(goal, called)).toContain("Quick-Fix Squad");
		}
	});

	test("its share grows with Crit Hours and the streak", () => {
		const hit = communityDamage(
			escorted(),
			{ robotsKilled: 100, tanksDestroyed: 1 },
			{ crit: 2, escort: ESCORT, phase: 0, week: 0 }
		);
		expect(hit.base).toBe(200);
		expect(hit.total).toBe(400);
		expect(hit.escortDamage).toBe(200);
	});
});
