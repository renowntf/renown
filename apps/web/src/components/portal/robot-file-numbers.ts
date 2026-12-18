// A robot's file number, as the Collector's Book prints it on its mount and
// on its file. The Enemies chapter opens with the Halloween bosses, then the
// robots by kind, then the robots only Attack on Teufort has, by kind; a file
// opened from anywhere else carries the same number.

import type { MvmRobotDefinition, MvmRobotKind } from "@renown/game-data";
import {
	AOT_ONLY_ROBOTS,
	HALLOWEEN_BOSSES,
	MVM_ROBOTS,
} from "@renown/game-data";

/** The Enemies chapter's robot sets, in the order the Book shows them. */
export const ROBOT_SETS: readonly {
	id: string;
	kinds: readonly MvmRobotKind[];
	title: string;
}[] = [
	{ id: "robots-bosses", kinds: ["boss"], title: "Bosses" },
	{ id: "robots-giants", kinds: ["giant"], title: "Giants" },
	{ id: "robots-ranks", kinds: ["robot"], title: "The ranks" },
	{
		id: "robots-support",
		kinds: ["support", "tank"],
		title: "Support and Tank",
	},
];

/** These robots in the order of the sets: bosses first, the Tank last. */
export function robotsBySet(
	robots: readonly MvmRobotDefinition[]
): MvmRobotDefinition[] {
	return ROBOT_SETS.flatMap((set) =>
		robots.filter((robot) => set.kinds.includes(robot.kind))
	);
}

const NUMBERS: ReadonlyMap<string, number> = new Map(
	[...robotsBySet(MVM_ROBOTS), ...robotsBySet(AOT_ONLY_ROBOTS)].map(
		(robot, index) => [robot.id, HALLOWEEN_BOSSES.length + index + 1]
	)
);

/** The number on a robot's file in the Book, or null for an unknown id. */
export function robotFileNumber(robotId: string): number | null {
	return NUMBERS.get(robotId) ?? null;
}
