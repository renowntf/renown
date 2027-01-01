import { expect, test } from "bun:test";
import type { Db } from "mongodb";

import { readPersonalSquad } from "./run-together";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";

// Example data only: the mercs, server and runs below are made up.

const ROWS = "renown_run_sessions";
const START = Date.UTC(2026, 10, 30, 8, 0, 0);

/** One merc's own run, from and to so many minutes after START. */
function ran(steamId: string, from: number, to: number) {
	return {
		runId: `mvm_decoy-s${START / 1000 + from * 60}`,
		serverId: "expeditions-01",
		steamId,
		syncedAt: new Date(START + to * 60_000),
	};
}

test("the mercs who shared the most time are kept, however many came and went", async () => {
	const database = createFakeMongoClient();
	const me = ran("me", 0, 120);
	database.seed(ROWS, [
		me,
		...Array.from({ length: 60 }, (_, index) =>
			ran(`passer-by-${index}`, index, index + 1)
		),
		ran("half", 60, 120),
		ran("whole", 1, 120),
	]);
	const squad = await readPersonalSquad<ReturnType<typeof ran>>(
		database as unknown as Db,
		ROWS,
		me,
		10
	);
	expect(squad).toHaveLength(10);
	expect(squad.slice(0, 3).map((row) => row.steamId)).toEqual([
		"me",
		"whole",
		"half",
	]);
});
