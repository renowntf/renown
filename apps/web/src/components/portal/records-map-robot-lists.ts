// The robots of a map's profile, from the game data alone: every robot its
// missions send, grouped by rank, and the bounties posted there. Apart from
// records-map-data.ts for the wall of maps, which needs none of it.

import {
	bountiesOfMission,
	MVM_ROBOTS,
	type MvmRobotBounty,
	type MvmRobotDefinition,
	type MvmRobotKind,
	robotsOfMission,
} from "@renown/game-data";

import type { ProfileMission } from "./records-map-data";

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
