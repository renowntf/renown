// What a map's profile lists, from the game data alone: its missions (with
// Attack on Teufort's routes on a stock map), every robot they send grouped
// by rank, and the bounties posted there; and the wall of every map with a
// mission, in its three shelves. No React, no API.

import {
	AOT_BLOCKED_MAPS,
	bountiesOfMission,
	EVERY_AOT_ROUTE,
	MAPS,
	MVM_MISSIONS,
	MVM_ROBOTS,
	type MvmRobotBounty,
	type MvmRobotDefinition,
	type MvmRobotKind,
	robotsOfMission,
	WORKSHOP_MAPS,
	WORKSHOP_MISSIONS,
} from "@renown/game-data";

export interface ProfileMission {
	difficulty: string;
	id: string;
	name: string;
	popfile: string;
	waves: number;
}

export function missionsOf(mapId: string): ProfileMission[] {
	const missions: ProfileMission[] = [...MVM_MISSIONS, ...WORKSHOP_MISSIONS]
		.filter((mission) => mission.mapId === mapId)
		.map((mission) => ({
			difficulty: mission.difficulty,
			id: mission.id,
			name: mission.name,
			popfile: mission.popfile,
			waves: mission.waves,
		}));
	// A stock TF2 map played as Mann vs. Machine runs Attack on Teufort's
	// missions.
	for (const route of EVERY_AOT_ROUTE) {
		if (route.mapId === mapId) {
			missions.push({
				difficulty: route.difficulty,
				id: route.id,
				name: route.label,
				popfile: route.popfile,
				waves: route.waves,
			});
		}
	}
	return missions;
}

const KIND_ORDER: readonly MvmRobotKind[] = [
	"boss",
	"giant",
	"tank",
	"robot",
	"support",
];

export const KIND_GROUPS: Record<MvmRobotKind, string> = {
	boss: "Bosses",
	giant: "Giants",
	robot: "Rank and file",
	support: "Support",
	tank: "Tanks",
};

export interface RobotRank {
	kind: MvmRobotKind;
	robots: MvmRobotDefinition[];
}

/** Every robot the missions send, toughest first, and the same robots
 * grouped by rank (bosses first). */
export function robotsOf(missions: readonly ProfileMission[]): {
	ranks: RobotRank[];
	robots: MvmRobotDefinition[];
} {
	const robotIds = new Set<string>();
	for (const mission of missions) {
		for (const { robot } of robotsOfMission(mission.id)) {
			robotIds.add(robot.id);
		}
	}
	const robots = MVM_ROBOTS.filter((robot) => robotIds.has(robot.id)).sort(
		(a, b) => b.health - a.health
	);
	const ranks = KIND_ORDER.map((kind) => ({
		kind,
		robots: robots.filter((robot) => robot.kind === kind),
	})).filter((rank) => rank.robots.length > 0);
	return { ranks, robots };
}

export function bountiesOf(
	missions: readonly ProfileMission[]
): MvmRobotBounty[] {
	return missions.flatMap((mission) => bountiesOfMission(mission.id));
}

/* ------------------------------------------------------------------------ */
/* The wall of maps                                                          */
/* ------------------------------------------------------------------------ */

export interface WallMap {
	/** The hardest and easiest difficulty among its missions. */
	hardest: string;
	id: string;
	label: string;
	missions: ProfileMission[];
	waves: number;
}

export interface WallShelf {
	id: "official" | "community" | "aot";
	label: string;
	maps: WallMap[];
	note: string;
}

const DIFFICULTY_ORDER: readonly string[] = [
	"normal",
	"intermediate",
	"advanced",
	"expert",
	"nightmare",
];

function wallMap(id: string, label: string): WallMap | null {
	const missions = missionsOf(id);
	// A map with nothing to play has no profile worth a place on the wall.
	if (missions.length === 0) {
		return null;
	}
	const hardest = missions.reduce(
		(top, mission) =>
			DIFFICULTY_ORDER.indexOf(mission.difficulty) >
			DIFFICULTY_ORDER.indexOf(top)
				? mission.difficulty
				: top,
		"normal"
	);
	return {
		hardest,
		id,
		label,
		missions,
		waves: missions.reduce((sum, mission) => sum + mission.waves, 0),
	};
}

function present(map: WallMap | null): map is WallMap {
	return map !== null;
}

/** Every map with a mission, on three shelves: Valve's own Mann vs. Machine
 * maps, the Steam Workshop's, and the stock maps Attack on Teufort invades. */
export function wallShelves(): WallShelf[] {
	const own = (source: (typeof MAPS)[number]["source"]) =>
		MAPS.filter((map) => map.source === source)
			.map((map) => wallMap(map.id, map.label))
			.filter(present);
	// MAPS holds Valve's maps and the AOT ones; the Workshop's are their own list.
	const community = WORKSHOP_MAPS.map((map) => wallMap(map.id, map.label))
		.filter(present)
		.sort((a, b) => a.label.localeCompare(b.label));
	const shelves: WallShelf[] = [
		{
			id: "official",
			label: "Mann Co. maps",
			maps: own("official"),
			note: "Valve's own",
		},
		{
			id: "community",
			label: "Community maps",
			maps: community,
			note: "From the Steam Workshop",
		},
		{
			id: "aot",
			label: "Attack on Teufort",
			maps: own("standard"),
			note: "Stock maps, invaded",
		},
	];
	return shelves.filter((shelf) => shelf.maps.length > 0);
}

export interface BlockedMapGroup {
	maps: { id: string; label: string }[];
	reason: string;
}

/** The normal maps AOT cannot run for Renown yet, grouped by the reason
 * (game-data aot-map-pool.ts), the biggest group first. */
export function blockedMapGroups(): BlockedMapGroup[] {
	const groups = new Map<string, BlockedMapGroup>();
	for (const map of AOT_BLOCKED_MAPS) {
		const reason = map.reason ?? "";
		const group = groups.get(reason) ?? { maps: [], reason };
		group.maps.push({ id: map.mapId, label: map.label });
		groups.set(reason, group);
	}
	return [...groups.values()].sort((a, b) => b.maps.length - a.maps.length);
}
