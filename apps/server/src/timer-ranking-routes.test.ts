import { describe, expect, test } from "bun:test";
import {
	type TimedRunMerc,
	type TimerBoard,
	type TimerCompare,
	type TimerPlayer,
	type TimerRanking,
	type TimerRunDetail,
	timerPoints,
	timerTierForPlace,
} from "@renown/game-data";

import {
	ada,
	ben,
	bestQueries,
	cy,
	database,
	dee,
	eve,
	evenSplits,
	getJson,
	LAUNCH_SEASON,
	MISSION,
	NEXT_SEASON,
	request,
	run,
	START,
	setSession,
	squadOf,
	useSeason,
	useTimerRoutes,
	WAVES,
} from "./timer-routes-harness";

useTimerRoutes();

describe("Timer ranking and players", () => {
	test("points add up over boards and give a rank title", async () => {
		// Doe's Drill: Ada, then Ben, then Cy.
		await run(500_000, squadOf(ada));
		await run(600_000, squadOf(ben));
		await run(700_000, squadOf(cy));
		// A second board where Ben holds the record.
		await run(200_000, squadOf(ben), {
			missionId: "mvm_example_custom",
			splitsMs: evenSplits(3, 200_000),
		});

		setSession({ user: { id: cy.id, name: cy.name } });
		const ranking = await getJson<TimerRanking>("/api/renown/timer/ranking");
		const benPoints = timerPoints(2, 3, WAVES) + timerPoints(1, 1, 3);
		const adaPoints = timerPoints(1, 3, WAVES);
		const cyPoints = timerPoints(3, 3, WAVES);
		expect(ranking.ranked).toBe(3);
		expect(
			ranking.rows.map((row) => [
				row.steamId,
				row.points,
				row.records,
				row.runs,
				row.place,
				row.tierId,
			])
		).toEqual([
			[ben.steamId, benPoints, 1, 2, 1, "collectors"],
			[ada.steamId, adaPoints, 1, 1, 2, timerTierForPlace(2, 3).id],
			[cy.steamId, cyPoints, 0, 1, 3, timerTierForPlace(3, 3).id],
		]);
		expect(ranking.you?.steamId).toBe(cy.steamId);

		const paged = await getJson<TimerRanking>(
			"/api/renown/timer/ranking?offset=2&limit=1"
		);
		expect(paged.rows.map((row) => row.place)).toEqual([3]);

		const season = await getJson<TimerRanking>(
			`/api/renown/timer/ranking?period=${LAUNCH_SEASON}`
		);
		expect(season.period).toBe(LAUNCH_SEASON);
		expect(season.rows.map((row) => row.points)).toEqual([
			benPoints,
			adaPoints,
			cyPoints,
		]);
		const future = await getJson<TimerRanking>(
			"/api/renown/timer/ranking?period=season-9"
		);
		expect(future).toMatchObject({ ranked: 0, rows: [], you: null });
	});

	test("the podium shows each merc as their class", async () => {
		await run(500_000, squadOf(ada));
		await run(600_000, [
			{ ...(squadOf(ben)[0] as TimedRunMerc), className: "medic" },
			// An unknown class name is left off, not passed on.
			{ ...(squadOf(eve)[0] as TimedRunMerc), className: "civilian" },
		]);
		await run(700_000, squadOf(cy));
		await run(800_000, squadOf(dee));
		database.seed("renown_player_classes", [
			{
				_id: ada.steamId,
				played: { at: new Date(START), classId: "sniper" },
			},
			{ _id: dee.steamId, played: { at: new Date(START), classId: "pyro" } },
		]);

		// A record board shows the class each merc set the time on.
		const board = await getJson<TimerBoard>(
			`/api/renown/timer/board?missionId=${MISSION}&track=mission`
		);
		expect(
			board.rows.map((row) => row.squad.map((merc) => merc.classId))
		).toEqual([["soldier"], ["medic", null], ["soldier"], ["soldier"]]);

		// The points ranking gives its top three their current class.
		const ranking = await getJson<TimerRanking>("/api/renown/timer/ranking");
		expect(
			ranking.rows.map((row) => [row.place, row.steamId, row.classId])
		).toEqual([
			[1, ada.steamId, "sniper"],
			[2, ben.steamId, null],
			[3, eve.steamId, null],
			[4, cy.steamId, undefined],
			[5, dee.steamId, undefined],
		]);
	});

	test("a tie on points goes to more records, then the merc seen first", async () => {
		await run(500_000, squadOf(ada));
		await run(500_000, squadOf(ben), {
			missionId: "mvm_example_custom",
			splitsMs: evenSplits(WAVES, 500_000),
		});
		const ranking = await getJson<TimerRanking>("/api/renown/timer/ranking");
		expect(ranking.rows[0]?.points).toBe(ranking.rows[1]?.points);
		expect(ranking.rows.map((row) => row.steamId)).toEqual([
			ada.steamId,
			ben.steamId,
		]);
	});

	test("a player page lists every personal best with its place", async () => {
		await run(500_000, squadOf(ada, ben));
		useSeason(NEXT_SEASON);
		await run(520_000, squadOf(ben));

		// Nobody Renown knows: no account, no play.
		expect(
			(await request("/api/renown/timer/players/76561198000000099")).status
		).toBe(404);
		expect((await request("/api/renown/timer/players/nope")).status).toBe(400);

		const player = await getJson<TimerPlayer>(
			`/api/renown/timer/players/${ben.steamId}`
		);
		expect(player).toMatchObject({
			displayName: ben.name,
			steamId: ben.steamId,
		});
		expect(
			player.personalBests
				.map((pb): unknown[] => [
					pb.category,
					pb.timeMs,
					pb.place,
					pb.seasonBestMs,
				])
				.sort()
		).toEqual(
			[
				["any", 500_000, 1, 520_000],
				["duo", 500_000, 1, null],
				["solo", 520_000, 1, 520_000],
				// Both runs had 6 or fewer on RED.
				["stock", 500_000, 1, 520_000],
			].sort()
		);
		const any = player.personalBests.find((pb) => pb.category === "any");
		expect(any).toMatchObject({
			finishers: 2,
			points: timerPoints(1, 2, WAVES),
			runId: "teufort-01:run-1",
			title: "Doe's Drill",
			track: "mission",
		});
		expect(any?.bestSegmentsMs).toHaveLength(WAVES);
		// Ada ran the same run, so she ties on everything; the Steam ID
		// settles it.
		expect(player.ranking).toMatchObject({ place: 2, records: 1, runs: 1 });
		expect(player.seasonRanking).toMatchObject({ place: 1, runs: 1 });
	});

	test("a player page asks no more queries for more personal bests", async () => {
		const page = async () => {
			bestQueries.count = 0;
			const player = await getJson<TimerPlayer>(
				`/api/renown/timer/players/${ada.steamId}`
			);
			return { player, queries: bestQueries.count };
		};
		await run(500_000, squadOf(ada));
		const first = await page();
		expect(first.player.personalBests).toHaveLength(3);

		for (const [missionId, adaMs, benMs] of [
			["mvm_example_one", 200_000, 210_000],
			["mvm_example_two", 220_000, 200_000],
			["mvm_example_three", 230_000, 220_000],
		] as const) {
			const fields = (timeMs: number) => ({
				missionId,
				splitsMs: evenSplits(3, timeMs),
			});
			// biome-ignore lint/performance/noAwaitInLoops: each run follows the last
			await run(adaMs, squadOf(ada), fields(adaMs));
			await run(benMs, squadOf(ben), fields(benMs));
		}
		await run(190_000, squadOf(cy, dee), {
			missionId: "mvm_example_three",
			splitsMs: evenSplits(3, 190_000),
		});
		const later = await page();
		expect(later.queries).toBe(first.queries);
		// The same places the boards themselves give: any, solo and stock.
		const places = (missionId: string) =>
			Object.fromEntries(
				later.player.personalBests
					.filter((pb) => pb.missionId === missionId)
					.map((pb) => [pb.category, [pb.place, pb.finishers]])
			);
		expect(places(MISSION)).toEqual({
			any: [1, 1],
			solo: [1, 1],
			stock: [1, 1],
		});
		expect(places("mvm_example_one")).toEqual({
			any: [1, 2],
			solo: [1, 2],
			stock: [1, 2],
		});
		expect(places("mvm_example_two")).toEqual({
			any: [2, 2],
			solo: [2, 2],
			stock: [2, 2],
		});
		// Cy and Dee's one run is one place and two finishers.
		expect(places("mvm_example_three")).toEqual({
			any: [3, 4],
			solo: [2, 2],
			stock: [3, 4],
		});
	});

	test("a merc who only signed in with Steam has a page too", async () => {
		// Eve has a Steam sign-in, no enlistment and no play.
		expect(
			await getJson<TimerPlayer>(`/api/renown/timer/players/${eve.steamId}`)
		).toMatchObject({
			personalBests: [],
			ranking: null,
			steamId: eve.steamId,
		});
	});

	test("a merc with a Renown account and no timed run has a page too", async () => {
		database.seed("renown_enlistments", [
			{ _id: eve.id, name: "Eve the Enlisted", steamId: eve.steamId },
		]);
		const player = await getJson<TimerPlayer>(
			`/api/renown/timer/players/${eve.steamId}`
		);
		expect(player).toMatchObject({
			displayName: "Eve the Enlisted",
			personalBests: [],
			ranking: null,
			seasonRanking: null,
			steamId: eve.steamId,
		});
		// Reported by a game server only: the name of their latest run.
		database.seed("renown_server_progress", [{ steamId: dee.steamId }]);
		database.seed("renown_run_sessions", [
			{ displayName: "Dee", runId: "r1", steamId: dee.steamId },
		]);
		expect(
			await getJson<TimerPlayer>(`/api/renown/timer/players/${dee.steamId}`)
		).toMatchObject({ displayName: "Dee", personalBests: [] });
	});

	test("a merc known only from a weapon level board has a page, never a 404", async () => {
		const onBoard = "76561198000000077";
		database.seed("renown_weapon_mastery", [
			{ _id: onBoard, counts: { wrench: { kills: 3 } }, steamId: onBoard },
		]);
		expect(
			await getJson<TimerPlayer>(`/api/renown/timer/players/${onBoard}`)
		).toMatchObject({ personalBests: [], ranking: null, steamId: onBoard });
	});
});

describe("Timer run detail and comparison", () => {
	test("a run shows its splits next to the record and loses its place when beaten", async () => {
		await run(600_000, squadOf(ada));
		await run(550_000, squadOf(ben));
		const first = await getJson<TimerRunDetail>(
			"/api/renown/timer/runs/teufort-01:run-1"
		);
		expect(first).toMatchObject({
			category: "any",
			mapId: "mvm_decoy",
			missionId: MISSION,
			place: 2,
			runId: "teufort-01:run-1",
			seasonId: LAUNCH_SEASON,
			startWave: 1,
			timeMs: 600_000,
			title: "Doe's Drill",
			track: "mission",
		});
		expect(first.record).toMatchObject({
			gapMs: 0,
			place: 1,
			runId: "teufort-01:run-2",
			timeMs: 550_000,
		});
		expect(first.record?.squad.map((merc) => merc.steamId)).toEqual([
			ben.steamId,
		]);

		await run(540_000, squadOf(ada));
		const replaced = await getJson<TimerRunDetail>(
			"/api/renown/timer/runs/teufort-01:run-1"
		);
		expect(replaced.place).toBeNull();
		const solo = await getJson<TimerRunDetail>(
			"/api/renown/timer/runs/teufort-01:run-3?category=solo"
		);
		expect(solo).toMatchObject({ category: "solo", place: 1 });

		expect(
			(await request("/api/renown/timer/runs/teufort-01:missing")).status
		).toBe(404);
		expect((await request("/api/renown/timer/runs/bad id")).status).toBe(404);
	});

	test("the game server gets the records and each merc's splits", async () => {
		await run(500_000, squadOf(ada, ben));
		useSeason(NEXT_SEASON);
		await run(560_000, squadOf(cy));
		const compare = await getJson<TimerCompare>(
			`/api/renown/timer/compare?missionId=${MISSION}&track=mission&steamIds=${ada.steamId},${cy.steamId},${eve.steamId}`
		);
		expect(compare).toMatchObject({
			category: "any",
			missionId: MISSION,
			record: {
				displayName: `${ada.name}, ${ben.name}`,
				splitsMs: evenSplits(WAVES, 500_000),
				timeMs: 500_000,
			},
			seasonRecord: { displayName: cy.name, timeMs: 560_000 },
			track: "mission",
		});
		expect(compare.mercs).toEqual([
			{
				bestSegmentsMs: Array.from({ length: WAVES }, () => 500_000 / WAVES),
				personalBestMs: 500_000,
				personalBestSplitsMs: evenSplits(WAVES, 500_000),
				place: 1,
				seasonBestMs: null,
				steamId: ada.steamId,
			},
			{
				bestSegmentsMs: Array.from({ length: WAVES }, () => 560_000 / WAVES),
				personalBestMs: 560_000,
				personalBestSplitsMs: evenSplits(WAVES, 560_000),
				place: 2,
				seasonBestMs: 560_000,
				steamId: cy.steamId,
			},
			{
				bestSegmentsMs: [],
				personalBestMs: null,
				personalBestSplitsMs: [],
				place: null,
				seasonBestMs: null,
				steamId: eve.steamId,
			},
		]);

		expect(compare.waveRecords).toEqual(
			Array.from({ length: WAVES }, (_, index) => ({
				displayName: `${ada.name}, ${ben.name}`,
				segmentMs: 500_000 / WAVES,
				wave: index + 1,
			}))
		);

		const tooMany = Array.from(
			{ length: 11 },
			(_, index) => `76561198000002${String(index).padStart(3, "0")}`
		).join(",");
		expect(
			(
				await request(
					`/api/renown/timer/compare?missionId=${MISSION}&track=mission&steamIds=${tooMany}`
				)
			).status
		).toBe(400);
		const empty = await getJson<TimerCompare>(
			"/api/renown/timer/compare?missionId=mvm_nobody&track=elite"
		);
		expect(empty).toMatchObject({
			mercs: [],
			record: null,
			seasonRecord: null,
			waveRecords: [],
		});
	});
});
