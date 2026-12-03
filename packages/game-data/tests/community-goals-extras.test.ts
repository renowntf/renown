// Community goals: the extras. Helpers are in community-goals-fixtures.ts.

import { describe, expect, test } from "bun:test";
import {
	SMISSMAS_SEASON_GOAL,
	communityContribution,
	communityContributorTier,
	communityDamage,
	communityRewards,
	communityVoiceLine,
	communityVoteWinner,
	computeCommunityGoal,
	describeCommunityEvent,
	planCommunityGoal,
} from "../src/index";
import { bare, hours, tally } from "./community-goals-fixtures";

describe("community goal extras", () => {
	test("the class weak point adds half again for runs with that class", () => {
		const goal = bare({
			classWeakPoint: { classes: ["demoman"], multiplier: 1.5 },
		});
		const hit = communityDamage(
			goal,
			{
				robotsKilled: 100,
				"robotsKilled~demoman": 40,
				"robotsKilled~pyro": 60,
			},
			{ day: 0, phase: 0, week: 0 }
		);
		expect(hit.total).toBe(120);
		expect(
			hit.hits.find((entry) => entry.sourceId === "class:demoman")
		).toEqual({
			count: 40,
			damage: 20,
			sourceId: "class:demoman",
		});
		const state = computeCommunityGoal(goal, [], hours(2));
		expect(state.weakClass).toBe("demoman");
	});

	test("the class of the day changes every day", () => {
		const plan = planCommunityGoal(SMISSMAS_SEASON_GOAL);
		expect(plan.weakClasses).toHaveLength(35);
		for (let day = 1; day < plan.weakClasses.length; day++) {
			expect(plan.weakClasses[day]).not.toBe(plan.weakClasses[day - 1]);
		}
	});

	test("plates soak a phase until the right stat breaks them", () => {
		const goal = bare({
			phases: [
				{ armor: 1, at: 1, line: "", name: "One", regenMultiplier: 1 },
				{
					armor: 0.5,
					at: 0.5,
					line: "",
					name: "Two",
					plates: {
						hp: 1000,
						name: "coal plates",
						otherShare: 0.5,
						sources: ["tanks"],
					},
					regenMultiplier: 1,
					weakPoints: { tanks: 2 },
				},
			],
		});
		const tallies = [
			tally(1, { robotsKilled: 6000 }),
			tally(2, { robotsKilled: 1000, tanksDestroyed: 4 }),
		];
		const mid = computeCommunityGoal(goal, tallies, hours(2));
		// Robots at half armour and half again behind plates: 250. Tanks (400)
		// go into the plates.
		expect(mid.hp).toBe(3750);
		expect(mid.plates).toEqual({ hp: 600, max: 1000, name: "coal plates" });
		expect(mid.events[0]?.plates).toBe(400);

		const broken = computeCommunityGoal(
			goal,
			[
				...tallies,
				tally(3, { tanksDestroyed: 10 }),
				tally(4, { robotsKilled: 1000 }),
			],
			hours(4)
		);
		// 1,000 from Tanks: 600 breaks the plates, 400 reaches the boss. Then
		// robots hit at plain half armour.
		expect(broken.hp).toBe(3750 - 400 - 500);
		expect(broken.plates).toBeNull();
		expect(broken.platesBroken).toEqual({ "1": hours(3) });
		expect(broken.events.some((event) => event.kind === "plates-broken")).toBe(
			true
		);
		expect(
			describeCommunityEvent(goal, {
				amount: 0,
				at: hours(3),
				hp: 1,
				kind: "plates-broken",
				phase: 1,
			})
		).toBe("The coal plates broke. Everything hits full force again.");

		// A merc's Tanks behind the plates still count as their damage.
		const mine = communityContribution(goal, broken, [
			tally(2, { robotsKilled: 100, tanksDestroyed: 1 }),
			tally(4, { robotsKilled: 100 }),
		]);
		expect(mine.damage).toBe(25 + 100 + 50);
	});

	test("Last Stand hits only land in the final hours", () => {
		const goal = bare({
			phases: [
				{ armor: 1, at: 1, line: "", name: "One", regenMultiplier: 1 },
				{
					armor: 1,
					at: 0.5,
					lastStand: {
						bonus: 100,
						finalHours: 24,
						name: "Last Stand",
						stat: "missionsCompleted",
					},
					line: "",
					name: "Two",
					regenMultiplier: 1,
				},
			],
		});
		const state = computeCommunityGoal(
			goal,
			[
				tally(1, { robotsKilled: 6000 }),
				tally(100, { missionsCompleted: 2 }),
				tally(150, { missionsCompleted: 2 }),
			],
			hours(160)
		);
		expect(state.bySource["last-stand"]).toEqual({ count: 2, damage: 200 });
		expect(state.hp).toBe(3800);
	});

	test("overkill is counted and pays its tier", () => {
		const goal = bare({
			rewards: [
				{
					description: "",
					id: "over",
					kind: "banner",
					name: "Over",
					overkill: 1500,
					when: "overkill",
					who: "everyone",
				},
			],
		});
		const state = computeCommunityGoal(
			goal,
			[tally(1, { robotsKilled: 12_000 })],
			hours(2)
		);
		expect(state.status).toBe("defeated");
		expect(state.overkill).toBe(2000);
		expect(state.events[0]?.overkill).toBe(2000);
		expect(
			communityRewards(goal, state, { damage: 10, rank: 4 })[0]?.status
		).toBe("earned");
		const small = computeCommunityGoal(
			goal,
			[tally(1, { robotsKilled: 10_500 })],
			hours(2)
		);
		expect(
			communityRewards(goal, small, { damage: 10, rank: 4 })[0]?.status
		).toBe("missed");
	});

	test("sabotage speeds repairs from its bulletin until it is stopped", () => {
		const goal = bare({
			regenPerHour: 100,
			sabotage: {
				chance: 1,
				pool: [
					{
						bulletin:
							"The elves are on overtime until somebody destroys {goal} Tanks.",
						damageOnDone: 500,
						dueAfterHours: 72,
						goal: 3,
						healOnMiss: 0,
						id: "overtime",
						opensAfterHours: 24,
						regenMultiplier: 2,
						stat: "tanksDestroyed",
						title: "Destroy {goal} Tanks",
					},
				],
			},
		});
		const tallies = [tally(1, { robotsKilled: 4000 })];
		const early = computeCommunityGoal(goal, tallies, hours(10));
		expect(early.objectives).toEqual([]);
		const mid = computeCommunityGoal(goal, tallies, hours(30));
		// 6,000, 23 hours at 100, 6 hours at 200.
		expect(mid.hp).toBe(9500);
		expect(mid.regenPerHour).toBe(200);
		expect(mid.objectives[0]?.kind).toBe("sabotage");
		expect(mid.objectives[0]?.status).toBe("open");
		const bulletin = mid.events.find((event) => event.kind === "sabotage");
		expect(bulletin?.at).toBe(hours(24));
		if (bulletin) {
			expect(describeCommunityEvent(goal, bulletin, mid.objectives)).toBe(
				"Mann Co. bulletin: The elves are on overtime until somebody destroys 3 Tanks."
			);
		}
		const stopped = computeCommunityGoal(
			goal,
			[...tallies, tally(30, { tanksDestroyed: 3 })],
			hours(31)
		);
		// At hour 30: 9,500 - 300 (Tanks) - 500 (stopped); then 100 an hour.
		expect(stopped.hp).toBe(8800);
		expect(stopped.objectives[0]?.status).toBe("done");
		expect(stopped.regenPerHour).toBe(100);
	});

	test("sabotage turns up in some weeks and not others, the same every time", () => {
		const weeksOf = () =>
			planCommunityGoal(SMISSMAS_SEASON_GOAL)
				.objectives.filter((entry) => entry.kind === "sabotage")
				.map((entry) => entry.week);
		const weeks = weeksOf();
		expect(weeks).toEqual(weeksOf());
		expect(weeks.length).toBeGreaterThan(0);
		expect(weeks.length).toBeLessThan(5);
		for (const entry of planCommunityGoal(SMISSMAS_SEASON_GOAL).objectives) {
			if (entry.kind === "sabotage") {
				expect(entry.bulletin ?? "{").not.toContain("{");
			}
		}
	});

	test("the weekly vote picks a modifier for the rest of the week", () => {
		const goal = bare({
			regenPerHour: 100,
			vote: {
				hours: 24,
				pool: [
					{
						damageMultiplier: 2,
						id: "big",
						line: "Big.",
						name: "Big",
						regenMultiplier: 0,
					},
					{
						damageMultiplier: 1,
						id: "calm",
						line: "Calm.",
						name: "Calm",
						regenMultiplier: 1,
					},
				],
			},
		});
		const votes = { "0": { big: 5, calm: 3 } };
		const tallies = [
			tally(10, { robotsKilled: 1000 }),
			tally(30, { robotsKilled: 1000 }),
		];
		const open = computeCommunityGoal(goal, tallies, hours(12), { votes });
		expect(open.ballot?.open).toBe(true);
		expect(open.ballot?.winner).toBeNull();
		expect(open.modifier).toBeNull();
		const state = computeCommunityGoal(goal, tallies, hours(40), { votes });
		// 9,000 at hour 10, back to full by 24, then 2,000 (doubled) and no
		// repairs.
		expect(state.hp).toBe(8000);
		expect(state.ballot?.winner).toBe("big");
		expect(state.ballot?.open).toBe(false);
		expect(state.modifier?.id).toBe("big");
		expect(state.regenPerHour).toBe(0);
		expect(state.events.find((event) => event.kind === "vote")?.at).toBe(
			hours(24)
		);
		const none = computeCommunityGoal(goal, tallies, hours(40));
		expect(none.modifier).toBeNull();
		expect(communityVoteWinner(["a", "b"], { a: 2, b: 2 })).toBe("a");
		expect(communityVoteWinner(["a", "b"], {})).toBeNull();
	});

	test("every week of the season has two vote options", () => {
		const plan = planCommunityGoal(SMISSMAS_SEASON_GOAL);
		expect(plan.ballots).toHaveLength(5);
		for (const ballot of plan.ballots) {
			expect(ballot).toHaveLength(2);
		}
	});

	test("result tiers: early and close", () => {
		const goal = bare({
			rewards: [
				{
					description: "",
					earlyHours: 72,
					id: "early",
					kind: "xp",
					name: "Early",
					when: "early",
					who: "everyone",
				},
				{
					closeShare: 0.1,
					description: "",
					id: "close",
					kind: "xp",
					name: "Close",
					when: "close",
					who: "everyone",
				},
			],
		});
		const me = { damage: 100, rank: 1 };
		const fast = computeCommunityGoal(
			goal,
			[tally(5, { robotsKilled: 10_000 })],
			hours(6)
		);
		expect(
			communityRewards(goal, fast, me).map((entry) => entry.status)
		).toEqual(["earned", "missed"]);
		const slow = computeCommunityGoal(
			goal,
			[tally(150, { robotsKilled: 10_000 })],
			hours(151)
		);
		expect(communityRewards(goal, slow, me)[0]?.status).toBe("missed");
		const late = computeCommunityGoal(goal, [], hours(120));
		expect(communityRewards(goal, late, me)[0]?.status).toBe("missed");
		const near = computeCommunityGoal(
			goal,
			[tally(5, { robotsKilled: 9500 })],
			hours(200)
		);
		expect(near.status).toBe("escaped");
		expect(
			communityRewards(goal, near, me).map((entry) => entry.status)
		).toEqual(["missed", "earned"]);
	});

	test("contributor tiers climb by damage", () => {
		const goal = SMISSMAS_SEASON_GOAL;
		expect(communityContributorTier(goal, 0)).toMatchObject({
			tier: null,
			toNext: 1000,
		});
		expect(communityContributorTier(goal, 12_000).tier?.metal).toBe("silver");
		expect(communityContributorTier(goal, 12_000).next?.metal).toBe("gold");
		expect(communityContributorTier(goal, 500_000)).toMatchObject({
			next: null,
			toNext: 0,
		});
		expect(communityContributorTier(goal, 500_000).tier?.metal).toBe(
			"australium"
		);
	});

	test("voice lines are the same for the same event", () => {
		const goal = SMISSMAS_SEASON_GOAL;
		const event = {
			amount: 50_000,
			at: hours(96),
			hp: 1,
			kind: "objective-missed" as const,
		};
		const line = communityVoiceLine(goal, event);
		expect(line).not.toBeNull();
		expect(communityVoiceLine(goal, event)).toEqual(line);
		expect(communityVoiceLine(goal, { ...event, kind: "damage" })).toBeNull();
		expect(
			communityVoiceLine(goal, { ...event, kind: "phase", phase: 3 })?.by
		).toBe("Gray Mann");
	});
});
