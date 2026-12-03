// Shared helpers of the community-goals-wild*.test.ts files: the small test
// boss and its tallies.

import {
	COMMUNITY_CLASSES,
	COMMUNITY_HOUR_MS,
	type CommunityGoalDefinition,
	type CommunityGoalEvent,
	type CommunityPhase,
	type CommunityTally,
	MVM_MISSIONS,
	MVM_ROBOTS,
} from "../src/index";

export const H = COMMUNITY_HOUR_MS;
export const START = Date.parse("2026-12-01T00:00:00.000Z");
export const END = Date.parse("2026-12-08T00:00:00.000Z");
export const iso = (t: number) => new Date(t).toISOString();
export const hours = (h: number) => iso(START + h * H);
export const tally = (
	h: number,
	counts: Record<string, number>
): CommunityTally => ({
	at: hours(h),
	counts,
});
export const tallyAt = (
	t: number,
	counts: Record<string, number>
): CommunityTally => ({
	at: iso(t),
	counts,
});
export const kinds = (events: readonly CommunityGoalEvent[]) =>
	events.map((event) => event.kind);
export const KNOWN = {
	missionIds: MVM_MISSIONS.map((mission) => mission.id),
	robotIds: MVM_ROBOTS.map((robot) => robot.id),
};

export const FLAT: CommunityPhase = {
	armor: 1,
	at: 1,
	line: "",
	name: "One",
	regenMultiplier: 1,
};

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
		endsAt: iso(END),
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
			FLAT,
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
		rewards: [],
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
		startsAt: iso(START),
		...overrides,
	};
}

/** No orders, no repairs and one phase, so only the mechanic under test
 * moves HP. */
export function bare(overrides: Partial<CommunityGoalDefinition> = {}) {
	return testGoal({
		objectives: { perWeek: 0, pinned: [], pool: [] },
		phases: [FLAT],
		regenPerHour: 0,
		...overrides,
	});
}

/** The first window that starts after the fight does (a tally right on the
 * start counts for nothing). */
export function laterWindow(
	windows: readonly { endsAt: string; startsAt: string }[]
) {
	const window = windows.find((entry) => Date.parse(entry.startsAt) > START);
	if (!window) {
		throw new Error("no window after the start");
	}
	return { end: Date.parse(window.endsAt), start: Date.parse(window.startsAt) };
}

export function wildGoal(overrides: Partial<CommunityGoalDefinition> = {}) {
	return testGoal({
		classResistance: { classes: COMMUNITY_CLASSES, multiplier: 0.5 },
		classWeakPoint: { classes: COMMUNITY_CLASSES, multiplier: 1.5 },
		components: {
			pool: [
				{
					bonus: 300,
					goal: 4,
					id: "treads",
					name: "Left Tread",
					stat: "bombResets",
				},
				{
					bonus: 300,
					goal: 6,
					id: "boiler",
					name: "Boiler",
					stat: "wavesCleared",
				},
			],
		},
		counterattack: { heal: 400, minDamage: 500, name: "Night shift" },
		critHours: {
			announced: true,
			hours: 2,
			multiplier: 2,
			name: "Crit Hours",
			perWeek: 2,
		},
		killstreak: {
			announceEvery: 3,
			max: 0.3,
			min: 150,
			name: "Rampage",
			stat: "robotsKilled",
			step: 0.1,
		},
		phases: [
			{
				...FLAT,
				escort: {
					bonus: 800,
					healPerHour: 10,
					hp: 600,
					name: "Medic Bot Squad",
					sources: ["robots"],
				},
			},
			{
				armor: 0.5,
				at: 0.5,
				line: "Angry.",
				name: "Two",
				regenMultiplier: 2,
				weakPoints: { tanks: 2 },
			},
		],
		regenPerHour: 0,
		secondWind: {
			below: 0.1,
			healTo: 0.3,
			name: "Sandvich Break",
			orderId: "tanks",
		},
		uber: {
			goal: 5,
			hours: 3,
			label: "Revive 5 teammates",
			name: "Pocket Uber",
			perWeek: 2,
			stat: "revives",
		},
		voice: {
			counterattack: [
				{ by: "Gray Mann", line: "Asleep at your posts, Administrator?" },
			],
			uber: [{ by: "The Administrator", line: "It is invulnerable. Pop it." }],
		},
		...overrides,
	});
}
