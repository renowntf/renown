import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
	AOT_ONLY_ROBOTS,
	AOT_ROBOTS,
	AOT_ROSTER_COMMIT,
	aotSightingsOf,
	BOOK_ROBOTS,
	bookRobotById,
} from "./aot-robots";
import { AOT_MISSION_ROUTES, AOT_POOL_ROUTES } from "./aot-routes";
import { MVM_ROBOTS } from "./mvm-robots";

const LOCK = JSON.parse(
	readFileSync(join(import.meta.dir, "../../../tools/aot.lock.json"), "utf8")
) as { commit: string };

describe("the AOT robot roster", () => {
	test("is read from the AOT commit the servers run", () => {
		// Run tools/aot-robot-roster.ts again after a new pin.
		expect(AOT_ROSTER_COMMIT).toBe(LOCK.commit);
	});

	test("every AOT mission, Defend and Attack, has its robots", () => {
		for (const route of [...AOT_MISSION_ROUTES, ...AOT_POOL_ROUTES]) {
			const robots = AOT_ROBOTS.filter((robot) =>
				robot.missions.some((each) => each.missionId === route.popfile)
			);
			expect(robots.length).toBeGreaterThan(0);
		}
	});

	test("the book files each robot once, stock ones first", () => {
		const ids = BOOK_ROBOTS.map((robot) => robot.id);
		expect(new Set(ids).size).toBe(ids.length);
		expect(BOOK_ROBOTS.slice(0, MVM_ROBOTS.length)).toEqual([...MVM_ROBOTS]);
		expect(BOOK_ROBOTS.length).toBe(MVM_ROBOTS.length + AOT_ONLY_ROBOTS.length);
		for (const robot of AOT_ONLY_ROBOTS) {
			expect(bookRobotById(robot.id)).toBe(robot);
		}
	});

	test("a stock robot AOT spawns too has its AOT sightings", () => {
		const shared = AOT_ROBOTS.filter((robot) =>
			MVM_ROBOTS.some((each) => each.id === robot.id)
		);
		expect(shared.length).toBeGreaterThan(0);
		for (const robot of shared) {
			expect(aotSightingsOf(robot.id).length).toBeGreaterThan(0);
		}
		expect(aotSightingsOf("no-such-robot")).toEqual([]);
	});
});
