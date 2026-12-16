// AOT routes: normal TF2 maps that the AOT plugin turns into Mann vs.
// Machine, each with its population file from the AOT repository.

import { AOT_POOL_MAPS } from "./aot-map-pool";
import type { MvmMissionDifficulty } from "./mvm-missions";

export interface AotRouteDefinition {
	description: string;
	/** From the popfile's name: ctf_2fort_adv_overclock is advanced. */
	difficulty: MvmMissionDifficulty;
	id: string;
	label: string;
	mapId: string;
	objective: string;
	popfile: string;
	sourceUrl: string;
	waves: number;
}

/** Where the AOT repository keeps the population files the server loads. */
const AOT_POPFILE_REPOSITORY =
	"https://github.com/AttackOnTeufort/AOT/blob/master/scripts/population";

/** The tier an AOT popfile names after its map. */
const AOT_TIERS: Readonly<Record<string, MvmMissionDifficulty>> = {
	adv: "advanced",
	exp: "expert",
	int: "intermediate",
	nor: "normal",
};

function aotDifficulty(mapId: string, popfile: string): MvmMissionDifficulty {
	const tier = popfile.slice(mapId.length + 1).split("_")[0] ?? "";
	const difficulty = AOT_TIERS[tier];
	if (!(popfile.startsWith(`${mapId}_`) && difficulty)) {
		throw new Error(`AOT popfile ${popfile} names no tier after ${mapId}`);
	}
	return difficulty;
}

/**
 * A route with its difficulty and the link to its population file in the
 * AOT repository.
 * `file` is the file's own name when it is a shared one without the map in
 * front (AOT_GetPopfileLoadName in the AOT plugin loads it that way).
 */
function aotRoute({
	file,
	waves,
	...route
}: Omit<AotRouteDefinition, "difficulty" | "sourceUrl"> & {
	file?: string;
}): AotRouteDefinition {
	return {
		...route,
		difficulty: aotDifficulty(route.mapId, route.popfile),
		sourceUrl: `${AOT_POPFILE_REPOSITORY}/${file ?? route.popfile}.pop`,
		waves,
	};
}

export const AOT_ROUTES: readonly AotRouteDefinition[] = [
	aotRoute({
		description:
			"Control-point breach route with a heavy final push through Badlands.",
		id: "badlands-machine-massacre",
		label: "Machine Massacre",
		mapId: "cp_badlands",
		objective: "Hold the control points through the breach",
		popfile: "cp_badlands_adv_machine_massacre",
		waves: 7,
	}),
	aotRoute({
		description:
			"Foundry control-point defense with a hard armored wave at the end.",
		id: "foundry-bone-shaker",
		label: "Bone Shaker",
		mapId: "cp_foundry",
		objective: "Keep the Foundry line from collapsing",
		popfile: "cp_foundry_adv_bone_shaker",
		waves: 8,
	}),
	aotRoute({
		description:
			"Viaduct point pressure turned into a long-form robot survival run.",
		id: "viaduct-cataclysm",
		label: "Cataclysm",
		mapId: "koth_viaduct",
		objective: "Own the point while the invasion escalates",
		popfile: "koth_viaduct_exp_cataclysm",
		waves: 7,
	}),
	aotRoute({
		description:
			"Payload-route invasion built for moving fights and split defenses.",
		file: "int_big_apple_barricade",
		id: "upward-big-apple-barricade",
		label: "Big Apple Barricade",
		mapId: "pl_upward",
		objective: "Stop the payload route from being overrun",
		popfile: "pl_upward_int_big_apple_barricade",
		waves: 6,
	}),
	aotRoute({
		description:
			"Two-fort crossfire with escalating robot lanes and no safe intel room.",
		id: "twofort-overclock",
		label: "Overclock",
		mapId: "ctf_2fort",
		objective: "Break the two-fort crossfire before the core falls",
		popfile: "ctf_2fort_adv_overclock",
		waves: 6,
	}),
];

/** The mission every map of the AOT map pool runs: Machine Massacre, as on
 * Badlands, which AOT fits to any map when it loads. Not Big Apple Barricade
 * (AOT's default): its first robots are gate bots and support Scouts, which
 * stay in their spawn on a map without gates or intel (test runs, #164). */
const AOT_POOL_MISSION = "adv_machine_massacre";

/**
 * One route for each map of the AOT map pool (aot-map-pool.ts) without a
 * route above: Expeditions and the Gauntlet pick these, the Missions
 * rotation keeps to AOT_ROUTES.
 */
export const AOT_POOL_ROUTES: readonly AotRouteDefinition[] =
	AOT_POOL_MAPS.filter(
		(map) => !AOT_ROUTES.some((route) => route.mapId === map.mapId)
	).map((map) =>
		aotRoute({
			description: `${map.label} as Mann vs. Machine: Machine Massacre, fitted to the map.`,
			file: AOT_POOL_MISSION,
			id: `${map.mapId.replaceAll("_", "-")}-machine-massacre`,
			label: "Machine Massacre",
			mapId: map.mapId,
			objective: "Hold the map while the robots keep coming",
			popfile: `${map.mapId}_${AOT_POOL_MISSION}`,
			waves: 7,
		})
	);

/** Every AOT route: the ones above and one for each map of the pool. */
export const EVERY_AOT_ROUTE: readonly AotRouteDefinition[] = [
	...AOT_ROUTES,
	...AOT_POOL_ROUTES,
];
