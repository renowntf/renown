// What a map's profile lists, from the game data alone: its missions (with
// Attack on Teufort's routes on a stock map), every robot they send grouped
// by rank, and the bounties posted there; and the wall of every map with a
// mission, in its three shelves. No React, no API.

import {
	AOT_ROUTES,
	bountiesOfMission,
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

/** An Attack on Teufort popfile names its difficulty: ctf_2fort_adv_overclock. */
const AOT_DIFFICULTY: Readonly<Record<string, string>> = {
	adv: "advanced",
	exp: "expert",
	int: "intermediate",
	nor: "normal",
};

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
	for (const route of AOT_ROUTES) {
		if (route.mapId === mapId) {
			const tier = route.popfile.slice(mapId.length + 1).split("_")[0] ?? "";
			missions.push({
				difficulty: AOT_DIFFICULTY[tier] ?? "advanced",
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
	const own = (source: string) =>
		MAPS.filter((map) => map.source === source)
			.map((map) => wallMap(map.id, map.label))
			.filter(present);
	const listed = new Set<string>(MAPS.map((map) => map.id));
	const community = [
		...own("workshop"),
		...WORKSHOP_MAPS.filter((map) => !listed.has(map.id))
			.map((map) => wallMap(map.id, map.label))
			.filter(present),
	].sort((a, b) => a.label.localeCompare(b.label));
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
