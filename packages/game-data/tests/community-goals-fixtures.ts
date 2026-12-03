// Shared helpers of community-goals*.test.ts: the small test boss and its
// tallies.

import {
	COMMUNITY_HOUR_MS,
	type CommunityGoalDefinition,
	type CommunityTally,
} from "../src/index";

const START = Date.parse("2026-12-01T00:00:00.000Z");
export const hours = (h: number) =>
	new Date(START + h * COMMUNITY_HOUR_MS).toISOString();
export const tally = (
	h: number,
	counts: Record<string, number>
): CommunityTally => ({
	at: hours(h),
	counts,
});

/** A small boss with round numbers, so every sum is easy to check. */
export function testGoal(
	overrides: Partial<CommunityGoalDefinition> = {}
): CommunityGoalDefinition {
	return {
		boss: {
			epithet: "Test",
			flavour: "A test.",
			name: "Testbot",
			robotId: "giant-heavy",
			title: "TESTBOT",
		},
		cadence: "weekly",
		enabled: true,
		endsAt: "2026-12-08T00:00:00.000Z",
		id: "test",
		maxHp: 10_000,
		name: "Test week",
		objectives: {
			perWeek: 0,
			pinned: [
				{
					damageOnDone: 1000,
					dueAfterHours: 48,
					goal: 5,
					healOnMiss: 2000,
					id: "tanks",
					stat: "tanksDestroyed",
					title: "Destroy {goal} Tanks",
				},
			],
			pool: [],
		},
		phases: [
			{ armor: 1, at: 1, line: "Fresh.", name: "One", regenMultiplier: 1 },
			{
				armor: 0.5,
				at: 0.5,
				line: "Angry.",
				name: "Two",
				penaltyMultiplier: 2,
				regenMultiplier: 2,
				weakPoints: { tanks: 2 },
			},
		],
		regenName: "Elves",
		regenPerHour: 100,
		rewards: [
			{
				description: "",
				id: "xp",
				kind: "xp",
				name: "XP",
				when: "always",
				who: "everyone",
				xp: 100,
			},
			{
				description: "",
				id: "title",
				kind: "title",
				minDamage: 500,
				name: "Title",
				when: "defeat",
				who: "everyone",
			},
			{
				description: "",
				id: "top",
				kind: "trophy",
				name: "Top",
				top: 3,
				when: "defeat",
				who: "top",
			},
		],
		seed: "test",
		sources: [
			{
				id: "robots",
				label: "Robots",
				stat: "robotsKilled",
				unit: ["robot", "robots"],
				verb: "destroyed",
				weight: 1,
			},
			{
				id: "tanks",
				label: "Tanks",
				stat: "tanksDestroyed",
				unit: ["Tank", "Tanks"],
				verb: "destroyed",
				weight: 100,
			},
		],
		startsAt: "2026-12-01T00:00:00.000Z",
		...overrides,
	};
}

export function bare(overrides: Partial<CommunityGoalDefinition> = {}) {
	return testGoal({
		objectives: { perWeek: 0, pinned: [], pool: [] },
		regenPerHour: 0,
		...overrides,
	});
}
