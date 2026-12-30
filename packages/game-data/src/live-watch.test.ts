import { describe, expect, test } from "bun:test";

import {
	parseWatchList,
	watchMatchApiPath,
	watchMatchPath,
	watchRadarTopic,
} from "./live-watch";

// The public watch list as the page reads it. Example data only.

describe("watch list", () => {
	test("reads matches and recent runs, and drops what it cannot show", () => {
		const answer = parseWatchList({
			matches: [
				{
					difficulty: "advanced",
					mapId: "mvm_coaltown",
					maxPlayers: 6,
					missionTitle: "Example Mission",
					mode: "expedition",
					phase: "setup",
					playedSeconds: 42,
					players: 3,
					playlistId: null,
					serverId: "ex-01",
					serverLabel: "Example 01",
					startedAt: "2026-12-12T10:00:00.000Z",
					updatedAt: "2026-12-12T10:05:00.000Z",
					wave: 0,
					waves: 7,
				},
				{ mapId: "mvm_coaltown", startedAt: "2026-12-12T10:00:00.000Z" },
				"nonsense",
			],
			recent: [
				{
					completed: true,
					endedAt: "2026-12-12T09:00:00.000Z",
					id: "ex-01:r1",
					mapId: "mvm_coaltown",
					missionTitle: "Example Mission",
					mode: "rift",
					players: 2,
					runPath: "https://example.com/elsewhere",
					wave: 7,
				},
				{ id: "ex-01:r2", mapId: "mvm_coaltown" },
			],
		});
		expect(answer?.matches).toEqual([
			{
				difficulty: "advanced",
				mapId: "mvm_coaltown",
				maxPlayers: 6,
				missionTitle: "Example Mission",
				mode: "expedition",
				phase: "setup",
				playedSeconds: 42,
				players: 3,
				playlistId: null,
				serverId: "ex-01",
				serverLabel: "Example 01",
				startedAt: "2026-12-12T10:00:00.000Z",
				updatedAt: "2026-12-12T10:05:00.000Z",
				// A match counts its wave from 1.
				wave: 1,
				waves: 7,
			},
		]);
		// A link off the site is never followed.
		expect(answer?.recent).toEqual([
			{
				completed: true,
				endedAt: "2026-12-12T09:00:00.000Z",
				id: "ex-01:r1",
				mapId: "mvm_coaltown",
				missionTitle: "Example Mission",
				mode: "rift",
				players: 2,
				runPath: null,
				wave: 7,
			},
		]);
		expect(parseWatchList(null)).toBeNull();
		expect(parseWatchList({})).toEqual({ matches: [], recent: [] });
	});

	test("knows how far the device's clock is from the API's", () => {
		const serverTime = "2026-12-12T10:05:00.000Z";
		const deviceNow = Date.parse(serverTime) + 300_000;
		expect(parseWatchList({ serverTime }, deviceNow)?.skewMs).toBe(-300_000);
		expect(parseWatchList({ serverTime: "noon" }, deviceNow)?.skewMs).toBe(
			undefined
		);
	});

	test("names the topic and the pages of a server", () => {
		expect(watchRadarTopic("ex-01")).toBe("watch:ex-01");
		expect(watchMatchPath("ex-01")).toBe("/live/ex-01");
		expect(watchMatchApiPath("ex-01")).toBe("/api/renown/watch/ex-01");
	});
});
