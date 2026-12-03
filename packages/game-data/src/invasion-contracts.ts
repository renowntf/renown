// The Invasion contracts every game server tracks. The plugin raises their
// events itself (renown/invasion_progress.inc) for the robot player who did
// the deed: "renown_bomb_deployed" when a bomb they carried goes off, and
// "renown_defender_destroyed" when they destroy one of RED's bots (filter
// "giant" 1 or 0).
//
// This file imports only types from index.ts, so index.ts can build on it.

import type { AdminContractDefinition } from "./contract-types";

/** The events the plugin raises in Invasion. */
export const INVASION_EVENTS = {
	bombDeployed: "renown_bomb_deployed",
	defenderDestroyed: "renown_defender_destroyed",
} as const;

function invasionContract(
	id: string,
	title: string,
	description: string,
	event: string,
	goal: number
): AdminContractDefinition {
	return {
		actorField: "player",
		actorType: "auto",
		amountField: "",
		cadence: "loop",
		description,
		displayName: title,
		event,
		filters: {},
		goal,
		id,
		mapId: "any",
		mission: "any",
		mode: "rift",
		progress: 0,
		reward: { badge: "", bonusXp: 0, cosmetic: "", title: "" },
		title,
	};
}

/** "Special delivery" and "Hostile takeover". */
export const INVASION_CONTRACTS: readonly AdminContractDefinition[] = [
	invasionContract(
		"invasion-special-delivery",
		"Special delivery",
		"Deploy 10 bombs in Invasion.",
		INVASION_EVENTS.bombDeployed,
		10
	),
	invasionContract(
		"invasion-hostile-takeover",
		"Hostile takeover",
		"Destroy 200 RED defenders in Invasion.",
		INVASION_EVENTS.defenderDestroyed,
		200
	),
];
