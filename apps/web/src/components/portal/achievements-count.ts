// Achievements' counting: every number comes from what the portal already
// holds (career stats and the Collector's Book), then the API's standing
// (achievements-served.ts) wins where it is ahead.

import type {
	AchievementSource,
	AchievementState,
	CatalogStatKey,
	PortalSnapshot,
} from "@renown/game-data";
import {
	ACHIEVEMENTS,
	achievementState,
	MVM_MISSIONS,
	MVM_ROBOTS,
} from "@renown/game-data";

import { clearedMissionIds } from "../mission-progress";
import type { RobotLogMap } from "../use-robot-log";

/** One achievement as the API keeps it: its tier and value. */
export interface ServedStanding {
	tier: number;
	value: number;
}

interface Counts {
	careerLevel: number;
	mapStamps: number;
	medals: number;
	missionsCleared: number;
	robotsLogged: number;
	spells: number;
}

function bookCounts(snapshot: PortalSnapshot, log: RobotLogMap | null): Counts {
	const cleared = clearedMissionIds(snapshot);
	const stock = MVM_MISSIONS.filter((mission) => cleared.has(mission.id));
	return {
		careerLevel: snapshot.progression.careerLevel,
		mapStamps: new Set(stock.map((mission) => mission.mapId)).size,
		medals: snapshot.seasonContracts.filter(
			(contract) => contract.progress >= contract.goal
		).length,
		missionsCleared: stock.length,
		robotsLogged: MVM_ROBOTS.filter(
			(robot) =>
				log?.has(robot.id) ||
				robot.missions.some((m) => cleared.has(m.missionId))
		).length,
		spells: snapshot.profile.spellTokens.length,
	};
}

function sourceValue(
	source: AchievementSource,
	snapshot: PortalSnapshot,
	counts: Counts
): number {
	switch (source.kind) {
		case "stat": {
			// A coin may count an MvM stat (mvm-stats.ts) the portal snapshot
			// does not carry; it reads as none yet.
			const stats: Readonly<Partial<Record<CatalogStatKey, number>>> =
				snapshot.defaultStats;
			return (stats[source.stat] ?? 0) / (source.scale ?? 1);
		}
		case "career-level":
			return counts.careerLevel;
		case "map-stamps":
			return counts.mapStamps;
		case "medals":
			return counts.medals;
		case "missions-cleared":
			return counts.missionsCleared;
		case "robots-logged":
			return counts.robotsLogged;
		case "spells":
			return counts.spells;
		default:
			return 0;
	}
}

export function achievementStates(
	snapshot: PortalSnapshot,
	authenticated: boolean,
	log: RobotLogMap | null = null
): AchievementState[] {
	const counts = bookCounts(snapshot, log);
	return ACHIEVEMENTS.map((definition) =>
		achievementState(
			definition,
			authenticated ? sourceValue(definition.source, snapshot, counts) : 0
		)
	);
}

/** The API's standing wins: a coin it struck is never lost, even when a
 * number drops. The site's own counting fills in until it answers. */
export function withServed(
	states: readonly AchievementState[],
	served: ReadonlyMap<string, ServedStanding> | null
): AchievementState[] {
	return states.map((state) => {
		const entry = served?.get(state.definition.id);
		if (!entry) {
			return state;
		}
		const tier = Math.max(state.tier, entry.tier);
		const { goals } = state.definition;
		return {
			...state,
			next: tier >= goals.length - 1 ? null : (goals[tier + 1] ?? null),
			tier,
			value: Math.max(state.value, entry.value),
		};
	});
}

/** Coins struck: one per tier reached, so tier -1 (unstruck) adds none. */
export function coinsStruck(states: readonly AchievementState[]): number {
	return states.reduce((sum, state) => sum + state.tier + 1, 0);
}
