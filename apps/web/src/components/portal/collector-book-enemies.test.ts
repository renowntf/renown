import { describe, expect, test } from "bun:test";
import type { PortalSnapshot } from "@renown/game-data";
import { AOT_ONLY_ROBOTS, MVM_ROBOTS } from "@renown/game-data";

import type { RobotLogLine } from "../use-robot-log";
import { robotsChapter } from "./collector-book-enemies";

// #234: a robot is collected the first time the merc meets it. The robots
// destroyed are counted apart. Example data only.

const SNAPSHOT = { missionContracts: [] } as unknown as PortalSnapshot;

function line(seen: number, destroyed: number): RobotLogLine {
	return {
		destroyed,
		firstMission: "mvm_decoy",
		firstSeenAt: "2026-11-20T12:00:00.000Z",
		seen,
	};
}

function entries(log: ReadonlyMap<string, RobotLogLine>, signedIn = true) {
	return new Map(
		robotsChapter(SNAPSHOT, signedIn, log)
			.sets.flatMap((set) => set.items)
			.map((item) => [item.id, item])
	);
}

describe("robots in the Collector's Book", () => {
	const [met, killed, never] = MVM_ROBOTS;
	const [aot] = AOT_ONLY_ROBOTS;
	if (!(met && killed && never && aot)) {
		throw new Error("no example robots");
	}
	const log = new Map([
		[met.id, line(2, 0)],
		// Logged as destroyed and never seen.
		[killed.id, line(0, 3)],
		[aot.id, line(1, 0)],
	]);

	test("a robot met is collected, on Attack on Teufort too", () => {
		const book = entries(log);
		expect(book.get(`robot-${met.id}`)).toMatchObject({
			count: 0,
			owned: true,
			progressText: "Met 2 · destroyed 0",
		});
		expect(book.get(`robot-${aot.id}`)?.owned).toBe(true);
	});

	test("a robot collected by destroying it stays collected", () => {
		expect(entries(log).get(`robot-${killed.id}`)).toMatchObject({
			count: 3,
			owned: true,
		});
	});

	test("a robot never met is missing, and a guest has none", () => {
		expect(entries(log).get(`robot-${never.id}`)).toMatchObject({
			owned: false,
			progressText: "Not met yet",
		});
		const guest = [...entries(log, false).values()];
		expect(guest.some((item) => item.owned)).toBe(false);
	});
});
