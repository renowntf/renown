// What a map's profile lists, from the game data alone: its missions (with
// Attack on Teufort's routes on a stock map), every robot they send grouped
// by rank, and the bounties posted there. No React, no API.

import {
	AOT_ROUTES,
	bountiesOfMission,
	MVM_MISSIONS,
	MVM_ROBOTS,
	type MvmRobotBounty,
	type MvmRobotDefinition,
	type MvmRobotKind,
	robotsOfMission,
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
