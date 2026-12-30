// AOT routes: normal TF2 maps that the AOT plugin turns into Mann vs.
// Machine, each with its population file from the AOT repository and the
// side the mercs play there, fixed for the whole mission (issue #177).

import {
	AOT_POOL_MAPS,
	type AotPoolMission,
	OWN_EXPEDITION_CONTRACT,
} from "./aot-map-pool";
import type { MvmMissionDifficulty } from "./mvm-missions";

/**
 * The side the mercs play on an AOT mission. Defend: RED, and the robots
 * attack as in Mann vs. Machine (AOT's aot_mode "defend"). Attack: BLU, from
 * BLU's own base on BLU's objective, while the robots defend RED's (aot_mode
 * "team", aot_team_start "blu", aot_blu_role "attack"). The game server sets
 * it before the map loads and keeps it until the mission ends.
 */
export type AotSide = "attack" | "defend";

export const AOT_SIDES: readonly AotSide[] = ["defend", "attack"];

export const AOT_SIDE_LABELS: Readonly<Record<AotSide, string>> = {
	attack: "Attack",
	defend: "Defend",
};

/**
 * Whether the Attack side is offered everywhere (rotation, Missions,
 * Expeditions, the Gauntlet and the mission picker). Off: Attack missions
 * are Invasion's alone (invasion-playlist.ts, #268), which takes them from
 * ATTACK_ROUTES; Renown pays the mercs on BLU there (#132,
 * renown/aot_side.inc). AOT_MISSION_ROUTES keeps both sides.
 */
export const AOT_ATTACK_MISSIONS_OPEN = false;

/** Whether playlists and the mission picker offer missions on this side. */
export function isAotSideOffered(side: AotSide): boolean {
	return side === "defend" || AOT_ATTACK_MISSIONS_OPEN;
}

export function isAotSide(value: unknown): value is AotSide {
	return value === "attack" || value === "defend";
}

export interface AotRouteDefinition {
	description: string;
	/** From the popfile's name: ctf_2fort_adv_overclock is advanced. */
	difficulty: MvmMissionDifficulty;
	id: string;
	label: string;
	mapId: string;
	objective: string;
	popfile: string;
	/** The side the mercs play for the whole mission. */
	side: AotSide;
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

/** The Missions routes with the mercs on RED. */
const DEFEND_ROUTES: readonly AotRouteDefinition[] = [
	aotRoute({
		description:
			"Control-point breach route with a heavy final push through Badlands.",
		id: "badlands-machine-massacre",
		label: "Machine Massacre",
		mapId: "cp_badlands",
		objective: "Hold the control points through the breach",
		popfile: "cp_badlands_adv_machine_massacre",
		side: "defend",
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
		side: "defend",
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
		side: "defend",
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
		side: "defend",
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
		side: "defend",
		waves: 6,
	}),
];

/**
 * The same missions with the mercs on BLU, attacking: every map above has an
 * objective BLU plays. Each wave runs on the map's own round timer (8 minutes
 * on a map without one, 2Fort), and on payload a wave's Tank drives for BLU
 * (AOT 1.5). Invasion's missions (invasion-playlist.ts).
 */
export const ATTACK_ROUTES: readonly AotRouteDefinition[] = [
	aotRoute({
		description:
			"Badlands from BLU's side: take the points while the robots hold RED's.",
		id: "badlands-machine-massacre-attack",
		label: "Machine Massacre",
		mapId: "cp_badlands",
		objective: "Take the control points from the robots",
		popfile: "cp_badlands_adv_machine_massacre",
		side: "attack",
		waves: 7,
	}),
	aotRoute({
		description:
			"Foundry from BLU's side: break the robots' hold on every point.",
		id: "foundry-bone-shaker-attack",
		label: "Bone Shaker",
		mapId: "cp_foundry",
		objective: "Take the Foundry points before the clock runs out",
		popfile: "cp_foundry_adv_bone_shaker",
		side: "attack",
		waves: 8,
	}),
	aotRoute({
		description:
			"Viaduct from BLU's side: take the hill and hold it against the robots.",
		id: "viaduct-cataclysm-attack",
		label: "Cataclysm",
		mapId: "koth_viaduct",
		objective: "Take the hill and keep it",
		popfile: "koth_viaduct_exp_cataclysm",
		side: "attack",
		waves: 7,
	}),
	aotRoute({
		description:
			"Upward from BLU's side: push the cart through the robots' defense.",
		file: "int_big_apple_barricade",
		id: "upward-big-apple-barricade-attack",
		label: "Big Apple Barricade",
		mapId: "pl_upward",
		objective: "Push the cart to the end of the track",
		popfile: "pl_upward_int_big_apple_barricade",
		side: "attack",
		waves: 6,
	}),
	aotRoute({
		description:
			"2Fort from BLU's side: carry RED's intelligence home through the robots.",
		id: "twofort-overclock-attack",
		label: "Overclock",
		mapId: "ctf_2fort",
		objective: "Capture RED's intelligence",
		popfile: "ctf_2fort_adv_overclock",
		side: "attack",
		waves: 6,
	}),
];

/** Every Missions route on both sides, offered or not. */
export const AOT_MISSION_ROUTES: readonly AotRouteDefinition[] = [
	...DEFEND_ROUTES,
	...ATTACK_ROUTES,
];

/** The Missions routes playlists and the mission picker offer now. */
export const AOT_ROUTES: readonly AotRouteDefinition[] =
	AOT_MISSION_ROUTES.filter((route) => isAotSideOffered(route.side));

/** The missions of the AOT map pool, which AOT fits to any map when it
 * loads. Machine Massacre (as on Badlands) by default; not Big Apple
 * Barricade (AOT's default), whose first robots are gate bots and support
 * Scouts that stay in their spawn on a map without gates or intel. A few
 * maps passed only with Big Apple Barricade (test runs, #164). */
export const AOT_POOL_MISSIONS: Readonly<
	Record<AotPoolMission, { label: string; slug: string; waves: number }>
> = {
	adv_machine_massacre: {
		label: "Machine Massacre",
		slug: "machine-massacre",
		waves: 7,
	},
	int_big_apple_barricade: {
		label: "Big Apple Barricade",
		slug: "big-apple-barricade",
		waves: 6,
	},
};

/**
 * One route for each map of the AOT map pool (aot-map-pool.ts) without a
 * route above: Expeditions and the Gauntlet pick these, the Missions
 * rotation keeps to AOT_ROUTES.
 */
export const AOT_POOL_ROUTES: readonly AotRouteDefinition[] =
	AOT_POOL_MAPS.filter(
		(map) => !AOT_ROUTES.some((route) => route.mapId === map.mapId)
	).map((map) => {
		const mission = AOT_POOL_MISSIONS[map.mission];
		return aotRoute({
			description: `${map.label} as Mann vs. Machine: ${mission.label}, fitted to the map.`,
			file: map.mission,
			id: `${map.mapId.replaceAll("_", "-")}-${mission.slug}`,
			label: mission.label,
			mapId: map.mapId,
			objective: "Hold the map while the robots keep coming",
			popfile: `${map.mapId}_${map.mission}`,
			side: "defend",
			waves: mission.waves,
		});
	});

/** The daily Expedition contract the pool maps with this mission share. */
export function aotPoolContractId(mission: AotPoolMission): string {
	return `daily-aot-pool-${AOT_POOL_MISSIONS[mission].slug}-expedition`;
}

/** The pool's routes with a daily Expedition contract of their own. */
export const AOT_POOL_OWN_ROUTES: readonly AotRouteDefinition[] =
	AOT_POOL_ROUTES.filter((route) => OWN_EXPEDITION_CONTRACT.has(route.mapId));

/** The routes the Collector's Book files: the ones whose own contract tells
 * when a merc cleared the map. A pool map with the shared contract has no
 * stamp, as nothing could ever fill it. */
export const AOT_BOOK_ROUTES: readonly AotRouteDefinition[] = [
	...AOT_MISSION_ROUTES,
	...AOT_POOL_OWN_ROUTES,
];

/** The daily Expedition contract a route counts for: its own, or its pool
 * mission's. */
export function aotExpeditionContractId(route: AotRouteDefinition): string {
	const pool =
		AOT_POOL_ROUTES.includes(route) && !AOT_POOL_OWN_ROUTES.includes(route)
			? AOT_POOL_MAPS.find((map) => map.mapId === route.mapId)
			: undefined;
	return pool
		? aotPoolContractId(pool.mission)
		: `daily-aot-${route.id}-expedition`;
}

/** Every AOT route offered: the Missions routes and one for each pool map. */
export const EVERY_AOT_ROUTE: readonly AotRouteDefinition[] = [
	...AOT_ROUTES,
	...AOT_POOL_ROUTES,
];

/** The side of an AOT mission by its route id; null for any other mission. */
export function findAotRouteSide(
	routeId: string | null | undefined
): AotSide | null {
	if (!routeId) {
		return null;
	}
	const route = [...AOT_MISSION_ROUTES, ...AOT_POOL_ROUTES].find(
		(item) => item.id === routeId
	);
	return route?.side ?? null;
}
