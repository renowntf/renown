import { describe, expect, test } from "bun:test";
import {
	type TimerBoard,
	type TimerFeedEntry,
	type TimerIndex,
	timerPoints,
} from "@renown/game-data";

import {
	ada,
	ben,
	cy,
	dee,
	evenSplits,
	getJson,
	LAUNCH_SEASON,
	MISSION,
	request,
	run,
	setSession,
	squadOf,
	useTimerRoutes,
	WAVES,
} from "./timer-routes-harness";

useTimerRoutes();

describe("Timer boards", () => {
	test("a squad run shows once, ranked by time, with points and paging", async () => {
		await run(600_000, squadOf(ada, ben));
		await run(550_000, squadOf(cy));
		await run(700_000, squadOf(dee));
		// Ada's slower solo run is not her best: it does not show.
		await run(650_000, squadOf(ada));

		const response = await request(
			`/api/renown/timer/board?missionId=${MISSION}&track=mission`
		);
		expect(response.headers.get("cache-control")).toContain("public");
		const board = (await response.json()) as TimerBoard;
		expect(board).toMatchObject({
			category: "any",
			finishers: 4,
			missionId: MISSION,
			period: "all",
			total: 3,
			track: "mission",
			you: null,
		});
		expect(
			board.rows.map((row) => [row.place, row.timeMs, row.gapMs, row.points])
		).toEqual([
			[1, 550_000, 0, timerPoints(1, 4, WAVES)],
			[2, 600_000, 50_000, timerPoints(2, 4, WAVES)],
			[3, 700_000, 150_000, timerPoints(3, 4, WAVES)],
		]);
		expect(board.rows[1]?.squad.map((merc) => merc.steamId)).toEqual([
			ada.steamId,
			ben.steamId,
		]);
		expect(board.rows[1]?.splitsMs).toHaveLength(WAVES);

		setSession({ user: { id: dee.id, name: dee.name } });
		const paged = await request(
			`/api/renown/timer/board?missionId=${MISSION}&track=mission&offset=1&limit=1`
		);
		expect(paged.headers.get("cache-control")).toContain("private");
		const page = (await paged.json()) as TimerBoard;
		expect(page.rows.map((row) => row.place)).toEqual([2]);
		expect(page.you).toMatchObject({ place: 3, timeMs: 700_000 });

		const duo = await getJson<TimerBoard>(
			`/api/renown/timer/board?missionId=${MISSION}&track=mission&category=duo`
		);
		expect(duo.total).toBe(1);
		expect(duo.finishers).toBe(2);

		expect(
			(
				await request(
					`/api/renown/timer/board?missionId=${MISSION}&track=mission&limit=101`
				)
			).status
		).toBe(400);
		expect(
			(await request("/api/renown/timer/board?missionId=Bad!&track=mission"))
				.status
		).toBe(400);
	});

	test("the index lists catalog missions and every board with runs", async () => {
		await run(600_000, squadOf(ada));
		await run(300_000, squadOf(ben), {
			splitsMs: evenSplits(4, 300_000),
			startWave: 5,
			track: "blitz",
		});
		setSession({ user: { id: ada.id, name: ada.name } });
		const index = await getJson<TimerIndex>("/api/renown/timer");
		expect(index.seasonId).toBe(LAUNCH_SEASON);
		const decoy = index.missions.find(
			(mission) => mission.missionId === MISSION && mission.track === "mission"
		);
		expect(decoy).toMatchObject({
			finishers: 1,
			mapId: "mvm_decoy",
			title: "Doe's Drill",
			waves: WAVES,
			you: { place: 1, timeMs: 600_000 },
		});
		expect(decoy?.record?.timeMs).toBe(600_000);
		expect(decoy?.seasonRecord?.timeMs).toBe(600_000);
		const blitz = index.missions.find(
			(mission) => mission.missionId === MISSION && mission.track === "blitz"
		);
		expect(blitz).toMatchObject({ finishers: 1, waves: 4, you: null });
		// A catalog mission nobody has cleared still has its empty board.
		const empty = index.missions.find(
			(mission) => mission.missionId !== MISSION && mission.track === "mission"
		);
		expect(empty).toMatchObject({ finishers: 0, record: null });
	});

	test("the recent feed is newest first and capped", async () => {
		await run(600_000, squadOf(ada));
		await run(590_000, squadOf(ben));
		const feed = await getJson<{ entries: TimerFeedEntry[] }>(
			"/api/renown/timer/recent?limit=1"
		);
		expect(feed.entries).toHaveLength(1);
		expect(feed.entries[0]).toMatchObject({
			gainMs: 10_000,
			kind: "record",
			runId: "teufort-01:run-2",
		});
		expect((await request("/api/renown/timer/recent?limit=51")).status).toBe(
			400
		);
	});
});
