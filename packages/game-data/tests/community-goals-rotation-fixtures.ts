// Shared helpers of community-goals-rotation*.test.ts.

import {
	COMMUNITY_HOUR_MS,
	COMMUNITY_WEEK_MS,
	type CommunityGoalDefinition,
	type CommunityTally,
	MVM_MISSIONS,
	MVM_ROBOTS,
	communitySeasonWindowAt,
	rotationSeasonGoal,
	rotationWeeklyGoal,
} from "../src/index";

export const KNOWN = {
	missionIds: MVM_MISSIONS.map((mission) => mission.id),
	robotIds: MVM_ROBOTS.map((robot) => robot.id),
};

export const YEAR_2027 = Date.parse("2027-01-01T00:00:00.000Z");
export const HOURS_2027 = 365 * 24;

export function featuredOf(goal: CommunityGoalDefinition): readonly string[] {
	return (
		goal.sources.find((entry) => entry.id === "featured")?.rotate?.pool ?? []
	);
}

export function covers(goal: CommunityGoalDefinition, at: number): boolean {
	return Date.parse(goal.startsAt) <= at && at < Date.parse(goal.endsAt);
}

export const WILD_PARTS = [
	"classResistance",
	"components",
	"counterattack",
	"critHours",
	"escort",
	"killstreak",
	"secondWind",
	"uber",
] as const;

export function wildPartsOf(goal: CommunityGoalDefinition): string[] {
	return WILD_PARTS.filter((part) =>
		part === "escort"
			? goal.phases.some((phase) => phase.escort)
			: goal[part] !== undefined
	);
}

/** One goal for every weekly boss of the roster, by boss name. */
export function everyWeeklyBoss(): Map<string, CommunityGoalDefinition> {
	const found = new Map<string, CommunityGoalDefinition>();
	for (let week = 0; week < 120; week++) {
		const goal = rotationWeeklyGoal(YEAR_2027 + week * COMMUNITY_WEEK_MS);
		if (!found.has(goal.boss.name)) {
			found.set(goal.boss.name, goal);
		}
	}
	return found;
}

/** One goal for every season boss of the roster, by boss name. */
export function everySeasonBoss(): Map<string, CommunityGoalDefinition> {
	const found = new Map<string, CommunityGoalDefinition>();
	for (let number = 5; number < 80; number++) {
		const goal = rotationSeasonGoal(
			communitySeasonWindowAt(Date.UTC(2026, 7 + number, 10))
		);
		if (!found.has(goal.boss.name)) {
			found.set(goal.boss.name, goal);
		}
	}
	return found;
}

/** `clears` merc clears spread over the fight, each with what comes with it,
 * as in "the weekly boss is sized for about a hundred mission clears". */
export function atPace(
	goal: CommunityGoalDefinition,
	clears: number
): CommunityTally[] {
	const start = Date.parse(goal.startsAt);
	const hours = (Date.parse(goal.endsAt) - start) / COMMUNITY_HOUR_MS - 8;
	return Array.from({ length: clears }, (_, index) => ({
		at: new Date(
			start + Math.ceil(((index + 1) * hours) / clears) * COMMUNITY_HOUR_MS
		).toISOString(),
		counts: {
			bombResets: 3,
			creditsCollected: 3000,
			giantsKilled: 6,
			missionsCompleted: 1,
			revives: 2,
			robotsKilled: 80,
			sentryBustersDestroyed: 1,
			tanksDestroyed: 1,
			wavesCleared: 7,
		},
	}));
}
