import { beforeEach, describe, expect, setSystemTime, test } from "bun:test";

import {
	database,
	downCollections,
	postJson,
	useRenownRoutes,
} from "./renown-routes-harness";
import {
	headers,
	list,
	merc,
	ranRow,
	recentIds,
	report,
	steamA,
	steamB,
} from "./live-watch-harness";
import { clearRadars } from "./routes/live-radar";
import { listenTo } from "./test-helpers/listen-mongo";

useRenownRoutes();

// What the live match and the watch page ask of the database: a game server
// reports every few seconds, and every open page asks at the same moment.

describe("Reads of the live matches", () => {
	beforeEach(() => {
		database.clear();
		downCollections.clear();
		// Also forgets the finished runs the last answers shared.
		clearRadars();
	});

	test("a report stores the match and builds no index: those are made at start", async () => {
		const asked = listenTo(database);
		try {
			const stored = await postJson(
				"/api/renown/server-live",
				report("expeditions-01", [merc(3, steamA), merc(4, steamB)]),
				headers
			);
			expect(stored.status).toBe(202);
			expect(asked.indexes).not.toContain("renown_live_matches");
		} finally {
			asked.stop();
		}
		expect(database.documents("renown_live_matches")).toMatchObject([
			{ _id: "expeditions-01", steamIds: [steamA, steamB] },
		]);
	});

	test("visitors who ask within a few seconds share one read of the runs, of the fields it shows", async () => {
		database.seed("renown_run_sessions", [
			ranRow("run-a", 10, { completed: true, stats: { kills: 42 } }),
			ranRow("run-a", 10, { squadCompleted: true, steamId: steamB }),
		]);
		const asked = listenTo(database);
		const reads = () => asked.finds("renown_run_sessions");
		try {
			const answers = await Promise.all(Array.from({ length: 5 }, list));
			for (const { answer } of answers) {
				expect(answer?.recent).toMatchObject([
					{ completed: true, id: "expeditions-01:run-a", players: 2, wave: 2 },
				]);
			}
			await list();
			expect(reads()).toEqual([
				{
					collection: "renown_run_sessions",
					fields: [
						"aotSide",
						"completed",
						"map",
						"missionId",
						"mode",
						"private",
						"runId",
						"serverId",
						"squadCompleted",
						"steamId",
						"syncedAt",
						"wave",
					],
				},
			]);
			setSystemTime(new Date(Date.now() + 5000));
			await list();
			expect(reads()).toHaveLength(2);
		} finally {
			asked.stop();
			setSystemTime();
		}
	});

	test("a change of the list, or a read that failed, is followed by a new read", async () => {
		downCollections.add("renown_run_sessions");
		expect(await recentIds()).toEqual([]);
		downCollections.clear();
		database.seed("renown_run_sessions", [ranRow("run-a", 10)]);
		expect(await recentIds()).toEqual(["expeditions-01:run-a"]);

		// A match begins, and the pages are told to ask again.
		database.seed("renown_run_sessions", [
			ranRow("run-b", 5),
			ranRow("run-a", 10),
		]);
		await postJson(
			"/api/renown/server-live",
			report("expeditions-01", [merc(3, steamA)]),
			headers
		);
		expect(await recentIds()).toEqual([
			"expeditions-01:run-b",
			"expeditions-01:run-a",
		]);
	});

	test("a server turned private leaves the finished matches at once", async () => {
		database.seed("renown_run_sessions", [ranRow("run-a", 10)]);
		expect(await recentIds()).toEqual(["expeditions-01:run-a"]);
		database.seed("renown_server_access", [
			{ _id: "expeditions-01", allow: [steamA], private: true },
		]);
		expect(await recentIds()).toEqual([]);
	});
});
