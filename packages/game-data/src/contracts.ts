// The built-in contracts: AOT routes, the map dailies and weeklies and the
// Expedition team objectives. Each counts an event the plugin can credit
// (contract-stat-events.ts). The season board and weapon mastery are in
// season-contracts.ts.

import { AOT_POOL_MAPS, type AotPoolMission } from "./aot-map-pool";
import {
	AOT_POOL_MISSIONS,
	AOT_POOL_OWN_ROUTES,
	AOT_ROUTES,
	type AotRouteDefinition,
	aotPoolContractId,
} from "./aot-routes";
import {
	contractEventFields,
	requiredStatKeyEvent,
} from "./contract-stat-events";
import { type ContractDefinition, emptyContractReward } from "./contract-types";
import {
	MVM_MAP_CONTRACTS,
	MVM_MISSION_CONTRACTS,
} from "./mvm-mission-contracts";
import { MVM_MISSIONS } from "./mvm-missions";
import { stockMvmMapLabel } from "./stock-map-labels";

function createAotRouteContract(
	route: AotRouteDefinition,
	cadence: "daily" | "weekly",
	mode: "rift" | "expedition",
	label: string
): ContractDefinition {
	return {
		actorField: "all",
		actorType: "index",
		amountField: "",
		cadence,
		description: `${route.label}: ${route.description}`,
		event: "mvm_wave_complete",
		filters: {},
		goal: route.waves,
		id: `${cadence}-aot-${route.id}-${mode}`,
		mapId: route.mapId,
		mission: route.popfile,
		mode,
		progress: 0,
		reward: emptyContractReward(),
		statKey: "wavesCleared",
		title: label,
	};
}

export const AOT_ROUTE_CONTRACTS: readonly ContractDefinition[] =
	AOT_ROUTES.flatMap((route) => [
		createAotRouteContract(
			route,
			"daily",
			"expedition",
			`${route.label} · Expedition`
		),
		createAotRouteContract(route, "daily", "rift", route.label),
		createAotRouteContract(route, "weekly", "rift", `${route.label} · Weekly`),
	]);

/**
 * The pool's routes run as Expeditions only. They share one daily contract per
 * mission: a contract for each of the many maps would push the list a game
 * server tracks past its limit (MAX_SERVER_CONTRACTS in workshop.ts). A pool
 * map's mission is "<map>_<mission>", so "contains:" matches it on any map.
 * The Smissmas maps keep the contracts they came with.
 */
export const AOT_POOL_ROUTE_CONTRACTS: readonly ContractDefinition[] = [
	...AOT_POOL_OWN_ROUTES.map((route) =>
		createAotRouteContract(
			route,
			"daily",
			"expedition",
			`${AOT_POOL_MAPS.find((map) => map.mapId === route.mapId)?.label ?? route.mapId} · Expedition`
		)
	),
	...Object.entries(AOT_POOL_MISSIONS).map(
		([file, mission]): ContractDefinition => ({
			actorField: "all",
			actorType: "index",
			amountField: "",
			cadence: "daily",
			description: `Clear ${mission.waves} waves of ${mission.label} on a normal TF2 map in Expeditions.`,
			event: "mvm_wave_complete",
			filters: {},
			goal: mission.waves,
			id: aotPoolContractId(file as AotPoolMission),
			mapId: "any",
			mission: `contains:${file}`,
			mode: "expedition",
			progress: 0,
			reward: emptyContractReward(),
			statKey: "wavesCleared",
			title: `${mission.label} · Expedition`,
		})
	),
];

/** A daily Expedition contract on one stock map, counted by its stat. */
function dailyMapContract(
	id: string,
	mapId: string,
	text: Pick<ContractDefinition, "goal" | "statKey" | "title"> & {
		/** The task, with the map's name passed in. */
		description: (map: string) => string;
	}
): ContractDefinition {
	return {
		...requiredStatKeyEvent(text.statKey),
		cadence: "daily",
		description: text.description(stockMvmMapLabel(mapId)),
		goal: text.goal,
		id,
		mapId,
		mode: "expedition",
		progress: 0,
		reward: emptyContractReward(),
		statKey: text.statKey,
		title: text.title,
	};
}

/**
 * The weekly Mission contract of one stock mission: clear its waves this
 * week. The goal is the mission's own wave count.
 */
function weeklyMissionContract(
	id: string,
	popfile: string
): ContractDefinition {
	const mission = MVM_MISSIONS.find((entry) => entry.popfile === popfile);
	if (!mission) {
		throw new Error(`Weekly contract for an unknown mission: ${popfile}`);
	}
	return {
		...requiredStatKeyEvent("wavesCleared"),
		cadence: "weekly",
		description: `Clear ${mission.waves} waves of ${mission.name} on ${stockMvmMapLabel(mission.mapId)} this week.`,
		goal: mission.waves,
		id,
		mapId: mission.mapId,
		mission: mission.popfile,
		mode: "rift",
		progress: 0,
		reward: emptyContractReward(),
		statKey: "wavesCleared",
		title: mission.name,
	};
}

/**
 * An Expedition team objective. It starts over each time the team completes
 * it (cadence "loop", contracts_events.inc AdvanceTeamObjectiveContracts).
 */
function teamObjectiveContract(
	id: string,
	objective: string,
	text: Pick<ContractDefinition, "description" | "goal" | "title">
): ContractDefinition {
	return {
		...contractEventFields("renown_team_objective", {
			filters: { objective },
		}),
		cadence: "loop",
		description: text.description,
		goal: text.goal,
		id,
		mapId: "any",
		mode: "expedition",
		progress: 0,
		reward: emptyContractReward(),
		statKey: "wavesCleared",
		title: text.title,
	};
}

export const CONTRACTS: readonly ContractDefinition[] = [
	dailyMapContract("daily-rottenburg-credits", "mvm_rottenburg", {
		description: (map) => `Collect 2,400 MvM credits on ${map}.`,
		goal: 2400,
		statKey: "creditsCollected",
		title: "Sweep the streets",
	}),
	dailyMapContract("daily-coaltown-credits", "mvm_coaltown", {
		description: (map) => `Collect 1,800 MvM credits on ${map}.`,
		goal: 1800,
		statKey: "creditsCollected",
		title: "Coal Town courier",
	}),
	dailyMapContract("daily-bigrock-giants", "mvm_bigrock", {
		description: (map) => `Help destroy 3 giant robots on ${map}.`,
		goal: 3,
		statKey: "giantsKilled",
		title: "BigRock giants",
	}),
	dailyMapContract("daily-decoy-assists", "mvm_decoy", {
		description: (map) => `Earn 25 assists on ${map}.`,
		goal: 25,
		statKey: "assists",
		title: "Decoy teamwork",
	}),
	dailyMapContract("daily-mannhattan-credits", "mvm_mannhattan", {
		description: (map) => `Pick up 2,400 MvM credits on ${map}.`,
		goal: 2400,
		statKey: "creditsCollected",
		title: "Metro money",
	}),
	dailyMapContract("daily-ghost-town-damage", "mvm_ghost_town", {
		description: (map) => `Deal 75,000 damage on ${map}.`,
		goal: 75_000,
		statKey: "damage",
		title: "Ghost Town pressure",
	}),
	dailyMapContract("daily-mannworks-credits", "mvm_mannworks", {
		description: (map) => `Pick up 2,400 MvM credits on ${map}.`,
		goal: 2400,
		statKey: "creditsCollected",
		title: "Mannworks payroll",
	}),
	weeklyMissionContract("weekly-mannworks-mission", "mvm_mannworks_advanced"),
	weeklyMissionContract("weekly-bigrock-mission", "mvm_bigrock_advanced2"),
	teamObjectiveContract("expedition-protect-engineers", "protect-engineer", {
		description:
			"Keep an objective Engineer or the Courier alive for 120 seconds of an Expedition.",
		goal: 120,
		title: "Protect the Engineers",
	}),
	teamObjectiveContract("expedition-engineer-melee", "protect-engineer-melee", {
		description:
			"Let the objective Engineers destroy 8 robots with their wrenches and sentries.",
		goal: 8,
		title: "Engineer escort",
	}),
	teamObjectiveContract("expedition-escort-courier", "escort-courier", {
		description: "Get the Courier to its drop point 3 times.",
		goal: 3,
		title: "Courier escort",
	}),
	...AOT_ROUTE_CONTRACTS,
	...AOT_POOL_ROUTE_CONTRACTS,
	...MVM_MISSION_CONTRACTS,
	...MVM_MAP_CONTRACTS,
] as const satisfies readonly ContractDefinition[];
