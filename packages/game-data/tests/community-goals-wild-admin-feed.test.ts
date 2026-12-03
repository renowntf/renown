// The wild mechanics of community goals: Admin checks, a merc's own damage, the feed and the Smissmas bosses. Helpers are in
// community-goals-wild-fixtures.ts.

import { describe, expect, test } from "bun:test";
import {
	type CommunityEventKind,
	type CommunityGoalDefinition,
	type CommunityGoalEvent,
	type CommunityTally,
	SMISSMAS_SEASON_GOAL,
	SMISSMAS_WEEKLY_GOALS,
	communityContribution,
	communityVoiceLine,
	computeCommunityGoal,
	describeCommunityEvent,
	planCommunityGoal,
	validateCommunityGoal,
} from "../src/index";
import {
	END,
	FLAT,
	H,
	KNOWN,
	hours,
	kinds,
	laterWindow,
	tally,
	tallyAt,
	wildGoal,
} from "./community-goals-wild-fixtures";

describe("Admin checks for the wild parts", () => {
	test("a good definition has no problems", () => {
		expect(validateCommunityGoal(wildGoal(), KNOWN)).toEqual([]);
	});

	test("each bad setting is reported", () => {
		const broken = wildGoal({
			classResistance: { classes: [], multiplier: 2 },
			components: { pool: [] },
			counterattack: { heal: -1, minDamage: 0 },
			critHours: { hours: 0, multiplier: 0.5, perWeek: 1.5 },
			killstreak: {
				announceEvery: 1.5,
				max: 0.2,
				min: 0,
				stat: "nothing" as never,
				step: 0.5,
			},
			secondWind: { below: 0.5, healTo: 0.4, orderId: "ghost" },
			uber: {
				class: "civilian",
				goal: 0,
				hours: 2,
				label: " ",
				perWeek: -1,
				stat: "nothing" as never,
			},
		});
		const problems = validateCommunityGoal(broken, KNOWN);
		for (const line of [
			"killstreak: no stat nothing",
			"killstreak: min must be above 0",
			"killstreak: step and max cannot be negative, step at most max",
			"killstreak: announceEvery must be a whole number from 1",
			"critHours: perWeek and hours must be whole numbers, hours from 1",
			"critHours: multiplier must be at least 1",
			"uber: perWeek and hours must be whole numbers, hours from 1",
			"uber: goal must be above 0",
			"uber: no stat nothing",
			"uber: no class civilian",
			"uber: label is empty",
			"secondWind: below must be above 0 and under healTo, healTo at most 1",
			"secondWind: no pinned order ghost",
			"counterattack: minDamage must be above 0, heal not negative",
			"components: the pool is empty",
			"classResistance: needs a class",
			"classResistance: multiplier must be 0 to 1",
		]) {
			expect(problems).toContain(line);
		}
	});

	test("windows that cannot fit a week, bad parts and bad classes", () => {
		const problems = validateCommunityGoal(
			wildGoal({
				classResistance: { classes: ["heavy", "civilian"], multiplier: 0.5 },
				components: {
					pool: [
						{
							bonus: 100,
							goal: 1,
							id: "part",
							name: "Part",
							stat: "bombResets",
						},
						{
							bonus: -1,
							goal: 0,
							id: "part",
							name: " ",
							stat: "nothing" as never,
						},
					],
				},
				critHours: { hours: 2, multiplier: 2, perWeek: 30 },
				uber: {
					goal: 1,
					hours: 3,
					label: "Pop it",
					perWeek: 30,
					stat: "revives",
				},
			}),
			KNOWN
		);
		for (const line of [
			"critHours and uber windows do not fit in a week",
			"component part twice",
			"component part: name is empty",
			"component part: no stat nothing",
			"component part: goal must be above 0, bonus not negative",
			"classResistance: no class civilian",
		]) {
			expect(problems).toContain(line);
		}
		const lonely = validateCommunityGoal(
			wildGoal({ classResistance: { classes: ["heavy"], multiplier: 0.5 } }),
			KNOWN
		);
		expect(lonely).toEqual([
			"classResistance: needs 2 classes or more next to a class weak point",
		]);
		// Without a weak point one class is fine.
		expect(
			validateCommunityGoal(
				wildGoal({
					classResistance: { classes: ["heavy"], multiplier: 0.5 },
					classWeakPoint: undefined,
				}),
				KNOWN
			)
		).toEqual([]);
	});

	test("a bad escort is reported, and so is one sharing a source with plates", () => {
		const problems = validateCommunityGoal(
			wildGoal({
				phases: [
					{
						...FLAT,
						escort: {
							bonus: -1,
							healPerHour: 0,
							hp: 0,
							name: " ",
							sources: [],
						},
					},
					{
						armor: 1,
						at: 0.6,
						escort: {
							bonus: 0,
							healPerHour: 0,
							hp: 10,
							name: "Guard",
							sources: ["ghosts", "tanks"],
						},
						line: "",
						name: "Two",
						regenMultiplier: 1,
					},
					{
						armor: 1,
						at: 0.3,
						line: "",
						name: "Three",
						plates: {
							hp: 100,
							name: "plates",
							otherShare: 0.5,
							sources: ["tanks"],
						},
						regenMultiplier: 1,
					},
				],
			}),
			KNOWN
		);
		for (const line of [
			"phase 1: escort needs a name",
			"phase 1: escort needs hp above 0",
			"phase 1: escort healPerHour and bonus cannot be negative",
			"phase 1: escort needs sources that hurt it",
			"phase 2: escort on no source ghosts",
			"phase 2: source tanks hits both the escort and the plates of phase 3",
		]) {
			expect(problems).toContain(line);
		}
		const same = validateCommunityGoal(
			wildGoal({
				phases: [
					{
						...FLAT,
						escort: {
							bonus: 0,
							healPerHour: 0,
							hp: 10,
							name: "Guard",
							sources: ["tanks"],
						},
						plates: {
							hp: 100,
							name: "plates",
							otherShare: 0.5,
							sources: ["tanks"],
						},
					},
				],
			}),
			KNOWN
		);
		expect(same).toContain(
			"phase 1: source tanks hits both the escort and the plates"
		);
	});
});

describe("a merc's own damage with the wild parts on", () => {
	test("two mercs who did half each add up to the community's damage", () => {
		const goal = wildGoal({ maxHp: 10_000_000 });
		const merc: CommunityTally[] = [];
		for (let h = 1; h <= 160; h++) {
			// A quiet stretch breaks the streak (and a day goes idle).
			if (h >= 40 && h < 100) {
				continue;
			}
			merc.push(
				tally(h, {
					revives: 1,
					robotsKilled: 100,
					"robotsKilled~scout": 20,
					"robotsKilled~soldier": 20,
					tanksDestroyed: 1,
				})
			);
		}
		const doubled = (list: CommunityTally[]) =>
			list.map((entry) => ({
				at: entry.at,
				counts: Object.fromEntries(
					Object.entries(entry.counts).map(([key, value]) => [key, value * 2])
				),
			}));
		const community = doubled(merc);
		const state = computeCommunityGoal(goal, community, END, {
			eventLimit: 5000,
		});
		// Every part had its say.
		expect(state.killstreak?.best).toBeGreaterThan(3);
		expect(state.uber?.windows.some((window) => window.poppedAt !== null)).toBe(
			true
		);
		expect(state.escortsDown["0"]).toBeDefined();
		expect(state.counterattack?.count).toBeGreaterThan(0);
		expect(
			state.events.some((event) => event.kind === "damage" && event.blocked)
		).toBe(true);

		const total = Object.values(state.bySource).reduce(
			(sum, entry) => sum + entry.damage,
			0
		);
		const mine = communityContribution(goal, state, merc);
		expect(mine.damage * 2).toBe(total);
		for (const [id, entry] of Object.entries(state.bySource)) {
			expect((mine.bySource[id]?.damage ?? 0) * 2).toBe(entry.damage);
		}
		// One merc who did all of it dealt all of it.
		expect(communityContribution(goal, state, community).damage).toBe(total);
	});

	test("hits an ÜberCharge soaked count for nobody", () => {
		const goal = wildGoal({ maxHp: 10_000_000 });
		const window = laterWindow(planCommunityGoal(goal).uberWindows);
		const tallies = [tallyAt(window.start + H, { robotsKilled: 100 })];
		const state = computeCommunityGoal(goal, tallies, window.start + 2 * H);
		expect(communityContribution(goal, state, tallies).damage).toBe(0);
	});
});

describe("the feed for the wild parts", () => {
	const goal = wildGoal();
	const base = { amount: 1200, at: hours(5), hp: 5000 };
	const NEW_KINDS: readonly CommunityEventKind[] = [
		"component-broken",
		"counterattack",
		"crit-hours",
		"escort",
		"escort-down",
		"killstreak",
		"killstreak-ended",
		"second-wind",
		"second-wind-stopped",
		"uber",
		"uber-faded",
		"uber-popped",
	];

	test("every new event kind reads as a line", () => {
		const extra: Partial<CommunityGoalEvent> = {
			componentId: "treads",
			dayDamage: 120,
			objectiveKey: "tanks:0",
			phase: 0,
			streak: 6,
			until: hours(7),
		};
		for (const kind of NEW_KINDS) {
			const line = describeCommunityEvent(goal, { ...base, ...extra, kind }, [
				{ key: "tanks:0", kind: "order", title: "Destroy 5 Tanks" },
			]);
			expect(line.length).toBeGreaterThan(10);
			expect(line).not.toContain("undefined");
			expect(line).not.toContain("NaN");
		}
		expect(
			describeCommunityEvent(goal, { ...base, kind: "uber", until: hours(7) })
		).toContain("Pocket Uber");
		expect(
			describeCommunityEvent(goal, {
				...base,
				kind: "component-broken",
				componentId: "treads",
			})
		).toBe("The Left Tread broke! 1,200 damage.");
		expect(
			describeCommunityEvent(goal, {
				...base,
				amount: 0,
				dayDamage: 10,
				kind: "counterattack",
			})
		).toContain("already at full health");
	});

	test("damage lines name the soak, the escort, crits and the streak", () => {
		expect(
			describeCommunityEvent(goal, {
				...base,
				amount: 0,
				blocked: 300,
				hits: [{ count: 300, damage: 300, sourceId: "robots" }],
				kind: "damage",
			})
		).toBe(
			"The community destroyed 300 robots, but the Pocket Uber soaked all 300 damage."
		);
		expect(
			describeCommunityEvent(goal, {
				...base,
				amount: 100,
				escort: 200,
				hits: [
					{ count: 300, damage: 300, sourceId: "robots" },
					{ count: 1, damage: 300, sourceId: "crit-hour" },
					{ count: 1, damage: 60, sourceId: "killstreak" },
				],
				kind: "damage",
				phase: 0,
			})
		).toBe(
			"The community destroyed 300 robots: 100 damage and 200 into the Medic Bot Squad. Crit Hours: +300. Rampage: +60."
		);
	});

	test("a whole fight's events all read, and the new cues have voice lines", () => {
		const tallies: CommunityTally[] = [];
		for (let h = 1; h <= 100; h++) {
			if (h >= 30 && h < 60) {
				continue;
			}
			tallies.push(
				tally(h, {
					bombResets: 1,
					revives: 2,
					robotsKilled: 200,
					tanksDestroyed: h % 10 === 0 ? 5 : 0,
					wavesCleared: 1,
				})
			);
		}
		const big = wildGoal({ maxHp: 100_000 });
		const state = computeCommunityGoal(big, tallies, END, { eventLimit: 5000 });
		const seen = new Set(kinds(state.events));
		for (const kind of [
			"escort",
			"escort-down",
			"killstreak",
			"crit-hours",
			"uber",
		] as const) {
			expect(seen.has(kind)).toBe(true);
		}
		for (const event of state.events) {
			const line = describeCommunityEvent(big, event, state.objectives);
			expect(line.length).toBeGreaterThan(0);
			expect(line).not.toContain("undefined");
		}
		expect(communityVoiceLine(goal, { ...base, kind: "uber" })?.by).toBe(
			"The Administrator"
		);
		expect(
			communityVoiceLine(goal, { ...base, kind: "counterattack" })?.by
		).toBe("Gray Mann");
		expect(
			communityVoiceLine(goal, { ...base, kind: "killstreak" })
		).toBeNull();
	});
});

describe("the Smissmas bosses wear the wild parts too", () => {
	const partsOf = (goal: CommunityGoalDefinition) =>
		[
			goal.classResistance && "classResistance",
			goal.components && "components",
			goal.counterattack && "counterattack",
			goal.critHours && "critHours",
			goal.phases.some((phase) => phase.escort) && "escort",
			goal.killstreak && "killstreak",
			goal.secondWind && "secondWind",
			goal.uber && "uber",
		].filter(Boolean);

	test("Saint Nickel has several, each weekly boss one or two", () => {
		expect(partsOf(SMISSMAS_SEASON_GOAL).length).toBeGreaterThanOrEqual(4);
		for (const goal of SMISSMAS_WEEKLY_GOALS) {
			expect(partsOf(goal).length).toBeGreaterThanOrEqual(1);
			expect(partsOf(goal).length).toBeLessThanOrEqual(2);
		}
	});

	test("each is valid and its HP numbers are shares of its health", () => {
		for (const goal of [SMISSMAS_SEASON_GOAL, ...SMISSMAS_WEEKLY_GOALS]) {
			expect(validateCommunityGoal(goal, KNOWN)).toEqual([]);
			for (const part of goal.components?.pool ?? []) {
				expect(part.bonus / goal.maxHp).toBeLessThanOrEqual(0.02);
			}
			if (goal.counterattack) {
				expect(goal.counterattack.heal / goal.maxHp).toBeLessThanOrEqual(0.02);
			}
			const escort = goal.phases.find((phase) => phase.escort)?.escort;
			if (escort) {
				expect(escort.bonus).toBeGreaterThan(escort.hp);
			}
		}
	});
});
