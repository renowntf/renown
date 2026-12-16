// The maps Renown runs, and the lookups by map and by run mission.

import { aotGameType } from "./aot-map-labels";
import { AOT_POOL_MAPS } from "./aot-map-pool";
import { EVERY_AOT_ROUTE } from "./aot-routes";
import type { GameModeId } from "./modes";
import { MVM_MISSIONS } from "./mvm-missions";
import { STOCK_MVM_MAP_LABELS } from "./stock-map-labels";
import { findWorkshopMap, WORKSHOP_MISSIONS, workshopCredit } from "./workshop";

export interface MapDefinition {
	id: string;
	label: string;
	modes: readonly GameModeId[];
	origin: string;
	source: "official" | "workshop" | "standard";
	threat: string;
}

const NAMED_MAPS = [
	{
		id: "mvm_rottenburg",
		label: STOCK_MVM_MAP_LABELS.mvm_rottenburg,
		modes: ["rift", "expedition"],
		origin: "Badlands",
		source: "official",
		threat: "Narrow streets, long sightlines",
	},
	{
		id: "mvm_mannworks",
		label: STOCK_MVM_MAP_LABELS.mvm_mannworks,
		modes: ["rift", "expedition"],
		origin: "Mann Co. Industrial",
		source: "official",
		threat: "Two-lane hatch pressure",
	},
	{
		id: "mvm_coaltown",
		label: STOCK_MVM_MAP_LABELS.mvm_coaltown,
		modes: ["rift", "expedition"],
		origin: "Coal Town",
		source: "official",
		threat: "Fast flank rotations",
	},
	{
		id: "mvm_bigrock",
		label: STOCK_MVM_MAP_LABELS.mvm_bigrock,
		modes: ["rift", "expedition"],
		origin: "Badlands Quarry",
		source: "official",
		threat: "Open arena, giant pushes",
	},
	{
		id: "mvm_mannhattan",
		label: STOCK_MVM_MAP_LABELS.mvm_mannhattan,
		modes: ["rift", "expedition"],
		origin: "Teufort Metro",
		source: "official",
		threat: "Gate control and bomb lanes",
	},
	{
		id: "mvm_decoy",
		label: STOCK_MVM_MAP_LABELS.mvm_decoy,
		modes: ["rift", "expedition"],
		origin: "Teufort Outskirts",
		source: "official",
		threat: "Split spawns and cover",
	},
	{
		id: "mvm_ghost_town",
		label: STOCK_MVM_MAP_LABELS.mvm_ghost_town,
		modes: ["rift", "expedition"],
		origin: "Ghost Town",
		source: "official",
		threat: "Endless route pressure",
	},
	{
		id: "cp_badlands",
		label: "Badlands",
		modes: ["rift", "expedition"],
		origin: "Teufort",
		source: "standard",
		threat: "Objective chain and breach points",
	},
	{
		id: "cp_foundry",
		label: "Foundry",
		modes: ["rift", "expedition"],
		origin: "Coal belt",
		source: "standard",
		threat: "Industrial lanes and control-point pressure",
	},
	{
		id: "koth_viaduct",
		label: "Viaduct",
		modes: ["rift", "expedition"],
		origin: "Arctic",
		source: "standard",
		threat: "Open point, sudden flanks",
	},
	{
		id: "pl_upward",
		label: "Upward",
		modes: ["rift", "expedition"],
		origin: "Badlands",
		source: "standard",
		threat: "Payload route invasion",
	},
	{
		id: "ctf_2fort",
		label: "2Fort",
		modes: ["rift", "expedition"],
		origin: "Teufort",
		source: "standard",
		threat: "Crossfire, intel rooms, and bridge pressure",
	},
] as const satisfies readonly MapDefinition[];

/** The normal maps of the AOT map pool (aot-map-pool.ts) not named above:
 * Expedition maps, shown on the map wall's Attack on Teufort shelf. */
const POOL_MAPS: readonly MapDefinition[] = AOT_POOL_MAPS.filter(
	(map) => !NAMED_MAPS.some((named) => named.id === map.mapId)
).map((map) => ({
	id: map.mapId,
	label: map.label,
	modes: ["expedition"],
	origin: aotGameType(map.mapId),
	source: "standard",
	threat: "A normal TF2 map, invaded through AOT",
}));

/** Every map Renown runs: Valve's MvM maps, then the normal (AOT) ones. */
export const MAPS: readonly MapDefinition[] = [...NAMED_MAPS, ...POOL_MAPS];

export function findMapById(mapId: string): MapDefinition | undefined {
	const map = MAPS.find((entry) => entry.id === mapId);
	if (map) {
		return map;
	}
	const workshop = findWorkshopMap(mapId);
	return workshop
		? {
				id: workshop.id,
				label: workshop.label,
				modes: ["rift", "expedition"],
				origin: "Steam Workshop",
				source: "workshop",
				threat: workshopCredit(workshop.authors),
			}
		: undefined;
}

const RUN_MISSION_WAVES: ReadonlyMap<string, number> = new Map(
	[
		...MVM_MISSIONS,
		...WORKSHOP_MISSIONS,
		...EVERY_AOT_ROUTE.map((route) => ({
			popfile: route.popfile,
			waves: route.waves,
		})),
	].map((mission): [string, number] => [
		mission.popfile.toLowerCase().replaceAll(/[^a-z0-9_-]/g, "-"),
		mission.waves,
	])
);

/**
 * How many waves the mission behind a run has, or undefined for a mission
 * outside the catalogs. A game server reports the population file name with
 * every character outside a-z, 0-9, "_" and "-" turned into "-".
 */
export function findMissionWaves(runMissionId: string): number | undefined {
	return RUN_MISSION_WAVES.get(runMissionId.toLowerCase());
}
