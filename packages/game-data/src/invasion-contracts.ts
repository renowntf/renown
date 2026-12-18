// The Invasion contracts every game server tracks, counted on Attack
// missions (invasion-playlist.ts, #268). Their ids are kept from the robot
// Invasion before it, so progress already made stays with them:
//   - "Special delivery" was deploying bombs. The mercs carry no bomb now;
//     the deed that wins an Attack wave is taking the map's objective, so it
//     counts TF2's own "teamplay_point_captured" for BLU (team 3), credited
//     to the cappers: a control point, a payload checkpoint or the hill.
//   - "Hostile takeover" was destroying RED's Defender Bots. The enemy on
//     RED is now the mission's robots, so it counts "renown_robot_destroyed"
//     with the filter "side" "attack" (robots.inc), credited like every robot
//     contract to each merc who helped.
//
// This file imports only types from index.ts, so index.ts can build on it.

import type { AdminContractDefinition } from "./contract-types";

/** The events the Invasion contracts count. */
export const INVASION_EVENTS = {
	pointCaptured: "teamplay_point_captured",
	robotDestroyed: "renown_robot_destroyed",
} as const;

/** TF2's BLU team number: the mercs' side on an Attack mission. */
const BLU_TEAM = "3";

function invasionContract(
	id: string,
	title: string,
	description: string,
	event: string,
	actorField: string,
	filters: Readonly<Record<string, string>>,
	goal: number
): AdminContractDefinition {
	return {
		actorField,
		actorType: "auto",
		amountField: "",
		cadence: "loop",
		description,
		displayName: title,
		event,
		filters: { ...filters },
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
		"Capture 10 points, checkpoints or hills on BLU in Invasion.",
		INVASION_EVENTS.pointCaptured,
		"cappers",
		{ team: BLU_TEAM },
		10
	),
	invasionContract(
		"invasion-hostile-takeover",
		"Hostile takeover",
		"Destroy 200 RED robots in Invasion.",
		INVASION_EVENTS.robotDestroyed,
		"all",
		{ side: "attack" },
		200
	),
];
