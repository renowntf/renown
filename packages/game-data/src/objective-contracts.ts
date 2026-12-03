// The team objective events Raid and Escort fire (`renown_team_objective`,
// the event the Expedition Courier uses) and the loop contracts that count
// them, seeded the way `expedition-escort-courier` is: every merc on the
// team gets the count, filtered by the objective.
//
// This file imports only types from index.ts, so index.ts can build on it.
// Keep this file the same in both worktrees.

import type { AdminContractDefinition } from "./contract-types";

/** The objective values the plugin sends with `renown_team_objective`. */
export const TEAM_OBJECTIVE_EVENTS = {
	/** All points captured before the clock. */
	raidClear: "raid-clear",
	/** One raid point captured. */
	raidPoint: "raid-point",
	/** All escort legs delivered. */
	escortClear: "escort-clear",
	/** One escort leg delivered. */
	escortLeg: "escort-leg",
} as const;

export type TeamObjectiveEvent =
	(typeof TEAM_OBJECTIVE_EVENTS)[keyof typeof TEAM_OBJECTIVE_EVENTS];

function objectiveContract(
	id: string,
	title: string,
	description: string,
	objective: TeamObjectiveEvent,
	goal: number
): AdminContractDefinition {
	return {
		actorField: "all",
		actorType: "index",
		amountField: "",
		cadence: "loop",
		description,
		displayName: title,
		event: "renown_team_objective",
		filters: { objective },
		goal,
		id,
		mapId: "any",
		mission: "any",
		mode: "expedition",
		progress: 0,
		reward: { badge: "", bonusXp: 0, cosmetic: "", title: "" },
		title,
	};
}

/** The four Raid and Escort contracts every game server tracks. */
export const OBJECTIVE_CONTRACTS: readonly AdminContractDefinition[] = [
	objectiveContract(
		"raid-point-by-point",
		"Point by point",
		"Capture 15 raid points.",
		TEAM_OBJECTIVE_EVENTS.raidPoint,
		15
	),
	objectiveContract(
		"raid-cleared",
		"Raid cleared",
		"Clear 3 raids before the clock runs out.",
		TEAM_OBJECTIVE_EVENTS.raidClear,
		3
	),
	objectiveContract(
		"escort-safe-passage",
		"Safe passage",
		"Deliver 9 escort legs.",
		TEAM_OBJECTIVE_EVENTS.escortLeg,
		9
	),
	objectiveContract(
		"escort-civilian-protection",
		"Civilian protection",
		"Clear 3 escorts before the clock runs out.",
		TEAM_OBJECTIVE_EVENTS.escortClear,
		3
	),
];
