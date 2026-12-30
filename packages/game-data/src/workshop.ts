// Community maps from the TF2 Steam Workshop and the missions that run on
// them. Game servers download the map from Steam by its Workshop id, and
// players get it from Steam when they join. The mission (population file) is
// not part of the Workshop item: it is published elsewhere by its author, so
// the catalog records where each file came from, who wrote it and under which
// terms.
//
// The catalog itself is workshop-catalog.ts, written by
// tools/workshop-import.ts from tools/workshop-sources.json. A new season adds
// entries to the sources file and runs the tool; nothing here changes.

import type {
	MvmGeneratedContract,
	MvmMissionDefinition,
} from "./mvm-missions";
import {
	WORKSHOP_CATALOG_FILES,
	WORKSHOP_CATALOG_MAPS,
	WORKSHOP_CATALOG_MISSIONS,
} from "./workshop-catalog";

export interface WorkshopMapDefinition {
	/** Season the map joined the catalog, for example "season-0". */
	addedIn: string;
	/** The authors' 64-bit Steam IDs, in the order of `authors`. */
	authorIds: readonly string[];
	authors: readonly string[];
	fileSizeBytes: number;
	/**
	 * The map's file name without ".bsp", lower case. The game server reports
	 * this name ("workshop/<id>.ugc<workshopId>" with the wrapping removed) and
	 * every Renown record uses it.
	 */
	id: string;
	/** The map's picture on this site, or null when none was saved. */
	image: string | null;
	label: string;
	/** When the Workshop file last changed, as Steam reported it. */
	updatedAt: string;
	workshopId: string;
}

export interface WorkshopMissionDefinition extends MvmMissionDefinition {
	/** Season the mission joined the catalog. */
	addedIn: string;
	/** Who wrote the mission, or "" when its source does not say. */
	author: string;
	bytes: number;
	/** Where the import tool downloads the population file from. */
	downloadUrl: string;
	/** The terms the source states for the file, in its own words. */
	licence: string;
	/** SHA-256 of the population file the catalog was built from. */
	sha256: string;
}

/**
 * The most contracts one game server tracks. The plugin's tables and the sync
 * payload are sized for it, so the catalog may not push the list past it.
 */
export const MAX_SERVER_CONTRACTS = 512;

export const WORKSHOP_MAPS: readonly WorkshopMapDefinition[] =
	WORKSHOP_CATALOG_MAPS;
export const WORKSHOP_MISSIONS: readonly WorkshopMissionDefinition[] =
	WORKSHOP_CATALOG_MISSIONS;

/**
 * Every population file a game server needs for the catalog, without ".pop":
 * the missions (workshop-files.ts names them) and the template files they
 * build on. They ship in game/tf/scripts/population.
 */
export const WORKSHOP_POPULATION_FILES: readonly string[] =
	WORKSHOP_CATALOG_FILES;

const MAP_BY_ID = new Map(WORKSHOP_MAPS.map((map) => [map.id, map]));
const MISSION_BY_POPFILE = new Map(
	WORKSHOP_MISSIONS.map((mission) => [mission.popfile, mission])
);

export function findWorkshopMap(
	mapId: string
): WorkshopMapDefinition | undefined {
	return MAP_BY_ID.get(mapId);
}

export function findWorkshopMission(
	popfile: string
): WorkshopMissionDefinition | undefined {
	return MISSION_BY_POPFILE.get(popfile);
}

/** The item's page on the Steam Workshop. */
export function workshopItemUrl(workshopId: string): string {
	return `https://steamcommunity.com/sharedfiles/filedetails/?id=${workshopId}`;
}

/** "by A", "by A and B", "by A, B and 2 more". Empty without authors. */
export function workshopCredit(authors: readonly string[]): string {
	const [first, second, ...rest] = authors;
	if (!first) {
		return "";
	}
	if (!second) {
		return `by ${first}`;
	}
	if (rest.length === 0) {
		return `by ${first} and ${second}`;
	}
	return `by ${first}, ${second} and ${rest.length} more`;
}

/** The id of the one contract a Workshop mission has: clear it. */
export function workshopMissionContractId(popfile: string): string {
	return `mission-${popfile.replaceAll(/[^a-z0-9]+/g, "-")}-complete`;
}

function missionContract(
	mission: WorkshopMissionDefinition
): MvmGeneratedContract {
	const map = findWorkshopMap(mission.mapId);
	return {
		actorField: "all",
		actorType: "index",
		amountField: "",
		cadence: "season",
		description: `Complete ${mission.name} on ${map ? map.label : mission.mapId}, all ${mission.waves} waves.`,
		event: "mvm_mission_complete",
		filters: {},
		goal: 1,
		id: workshopMissionContractId(mission.popfile),
		mapId: mission.mapId,
		mission: mission.popfile,
		mode: "rift",
		progress: 0,
		reward: { badge: "", bonusXp: 0, cosmetic: "", title: "" },
		statKey: "missionsCompleted",
		title: `${mission.name} clear`,
	};
}

/** One "clear it" contract for every Workshop mission in the catalog. */
export const WORKSHOP_MISSION_CONTRACTS: readonly MvmGeneratedContract[] =
	WORKSHOP_MISSIONS.map(missionContract);

/** The Workshop missions an operator has turned on, map and mission both. */
export function enabledWorkshopMissions(
	enabledMapIds: readonly string[],
	enabledMissionIds: readonly string[]
): readonly WorkshopMissionDefinition[] {
	const maps = new Set(enabledMapIds);
	const missions = new Set(enabledMissionIds);
	return WORKSHOP_MISSIONS.filter(
		(mission) => maps.has(mission.mapId) && missions.has(mission.popfile)
	);
}

const WORKSHOP_CONTRACT_IDS: ReadonlySet<string> = new Set(
	WORKSHOP_MISSION_CONTRACTS.map((contract) => contract.id)
);

/**
 * The contract list with one contract for every enabled Workshop mission and
 * none for a Workshop mission that is off, so nobody is shown a contract they
 * cannot play. It is safe to run on a list it already ran on. Other contracts
 * are kept as they are, and the list never grows past what a game server can
 * track.
 */
export function withWorkshopContracts<Contract extends { id?: string }>(
	contracts: readonly Contract[],
	enabledMapIds: readonly string[],
	enabledMissionIds: readonly string[]
): readonly (Contract | MvmGeneratedContract)[] {
	const enabled = enabledWorkshopMissions(enabledMapIds, enabledMissionIds);
	const wanted = new Set(
		enabled.map((mission) => workshopMissionContractId(mission.popfile))
	);
	const kept = contracts.filter(
		(contract) =>
			!(
				contract.id &&
				WORKSHOP_CONTRACT_IDS.has(contract.id) &&
				!wanted.has(contract.id)
			)
	);
	const known = new Set(kept.map((contract) => contract.id));
	const room = Math.max(0, MAX_SERVER_CONTRACTS - kept.length);
	const extra = enabled
		.map(missionContract)
		.filter((contract) => !known.has(contract.id))
		.slice(0, room);
	if (extra.length === 0 && kept.length === contracts.length) {
		return contracts;
	}
	return [...kept, ...extra];
}
