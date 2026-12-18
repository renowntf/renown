// The robots of Attack on Teufort: every robot template the AOT missions
// spawn, read from their population files (tools/aot-robot-roster.ts). Many
// are TF2 robots the stock roster has already; the rest only come in AOT.
// The Collector's Book files both, so a robot met on an AOT map has its
// entry the way a stock one has.

import {
	AOT_ROBOTS_GENERATED,
	AOT_ROSTER_COMMIT as ROSTER_COMMIT,
} from "./aot-robots.generated";
import {
	MVM_ROBOTS,
	type MvmRobotDefinition,
	type MvmRobotSighting,
	robotById,
} from "./mvm-robots";

/** The AOT commit the roster was read from: tools/aot.lock.json's pin. */
export const AOT_ROSTER_COMMIT = ROSTER_COMMIT;

/** Every robot an AOT mission spawns, with its AOT sightings only (the
 * missionId is the route's popfile, which Defend and Attack share). */
export const AOT_ROBOTS: readonly MvmRobotDefinition[] = AOT_ROBOTS_GENERATED;

const AOT_BY_ID = new Map(AOT_ROBOTS.map((robot) => [robot.id, robot]));

const STOCK_IDS = new Set(MVM_ROBOTS.map((robot) => robot.id));

/** The AOT robots the stock roster has not: they only come in AOT. */
export const AOT_ONLY_ROBOTS: readonly MvmRobotDefinition[] = AOT_ROBOTS.filter(
	(robot) => !STOCK_IDS.has(robot.id)
);

/** Every robot the Collector's Book files: the stock roster, then the
 * robots only AOT has. */
export const BOOK_ROBOTS: readonly MvmRobotDefinition[] = [
	...MVM_ROBOTS,
	...AOT_ONLY_ROBOTS,
];

/** Where a robot comes in AOT: none for a robot no AOT mission spawns. */
export function aotSightingsOf(id: string): readonly MvmRobotSighting[] {
	return AOT_BY_ID.get(id)?.missions ?? [];
}

/** A robot of the book by its id: the stock one, else the AOT one. */
export function bookRobotById(id: string): MvmRobotDefinition | undefined {
	return robotById(id) ?? AOT_BY_ID.get(id);
}
