import { describe, expect, setSystemTime, test } from "bun:test";
import {
	findMissionWaves,
	type TimedRunMerc,
	type TimerBoard,
	type TimerFeedEntry,
	type TimerRunDetail,
	type TimerSubmitAnswer,
} from "@renown/game-data";

import {
	ada,
	ben,
	clock,
	cy,
	database,
	dee,
	eve,
	evenSplits,
	getJson,
	LAUNCH_SEASON,
	lateJoiner,
	MISSION,
	NEXT_SEASON,
	outcome,
	postRun,
	request,
	run,
	runBody,
	squadOf,
	staleBests,
	syncToken,
	useSeason,
	useTimerRoutes,
	WAVES,
} from "./timer-routes-harness";

useTimerRoutes();

describe("Submitting a timed run", () => {
	test("only a known game server with the sync token may submit", async () => {
		expect((await postRun(runBody(600_000, squadOf(ada)), null)).status).toBe(
			503
		);
		expect(
			(await postRun(runBody(600_000, squadOf(ada)), "wrong-token")).status
		).toBe(503);
		expect(
			(
				await postRun(
					runBody(600_000, squadOf(ada), { serverId: "stranger-01" })
				)
			).status
		).toBe(403);
		const form = await request("/api/renown/timer/runs", {
			body: "x=1",
			headers: {
				authorization: `Bearer ${syncToken}`,
				"content-type": "application/x-www-form-urlencoded",
			},
			method: "POST",
		});
		expect(form.status).toBe(415);
		expect(database.documents("renown_timed_runs")).toHaveLength(0);
	});

	test("a run that breaks the timer rules is refused", async () => {
		const refused = async (body: Record<string, unknown>) => {
			const answer = await postRun(body);
			expect(answer.status).toBe(400);
			return answer.data.error;
		};
		expect(
			await refused(
				runBody(600_000, squadOf(ada), { splitsMs: evenSplits(7, 600_000) })
			)
		).toBe("Run splits do not match the mission's waves");
		const tooFast = evenSplits(WAVES, 600_000);
		tooFast[1] = (tooFast[0] ?? 0) + 5000;
		expect(
			await refused(runBody(600_000, squadOf(ada), { splitsMs: tooFast }))
		).toBe("A wave was cleared faster than a wave can be");
		expect(
			await refused(
				runBody(600_000, squadOf(ada), {
					splitsMs: evenSplits(WAVES, 590_000),
				})
			)
		).toBe("The last split must be the run time");
		expect(await refused(runBody(600_000, [lateJoiner(ada)]))).toBe(
			"Nobody played the run from the start"
		);
		expect(
			await refused(runBody(600_000, [...squadOf(ada), ...squadOf(ada)]))
		).toBe("A merc is listed twice");
		expect(
			await refused(runBody(600_000, squadOf(ada), { startWave: 3 }))
		).toBe("Only Blitz starts after wave 1");
		// The schema is strict: no unknown field, no short Steam ID.
		expect(
			await refused(runBody(600_000, squadOf(ada), { cheats: true }))
		).toBe("Invalid timed run");
		expect(
			await refused(
				runBody(600_000, [
					{ ...(squadOf(ada)[0] as TimedRunMerc), steamId: "123" },
				])
			)
		).toBe("Invalid timed run");
		expect(
			await refused(runBody(600_000, squadOf(ada), { track: "moon" }))
		).toBe("Invalid timed run");
		expect(database.documents("renown_timed_runs")).toHaveLength(0);
	});

	test("a run that lost waves keeps its time and says how many", async () => {
		const first = await run(600_000, squadOf(ada), { lostTries: 3 });
		// An older plugin sends no lost tries: its runs lost no wave.
		const second = await run(700_000, squadOf(ben));
		const detail = await getJson<TimerRunDetail>(
			`/api/renown/timer/runs/${first.runId}`
		);
		expect(detail).toMatchObject({ lostTries: 3, timeMs: 600_000 });
		const clean = await getJson<TimerRunDetail>(
			`/api/renown/timer/runs/${second.runId}`
		);
		expect(clean).toMatchObject({ lostTries: 0, record: { lostTries: 3 } });
		const board = await getJson<TimerBoard>(
			`/api/renown/timer/board?missionId=${MISSION}&track=mission`
		);
		expect(board.rows.map((row) => row.lostTries)).toEqual([3, 0]);
		const wrong = await postRun(
			runBody(600_000, squadOf(ada), { lostTries: -1 })
		);
		expect(wrong.status).toBe(400);
	});

	test("a run finished outside the clock window is refused", async () => {
		const body = runBody(600_000, squadOf(ada));
		setSystemTime(new Date(clock + 301_000));
		expect((await postRun(body)).status).toBe(409);
		expect(database.documents("renown_timer_pbs")).toHaveLength(0);
	});

	test("a mission outside the catalog takes any number of waves", async () => {
		const answer = await run(200_000, squadOf(ada), {
			missionId: "mvm_example_custom",
			splitsMs: evenSplits(3, 200_000),
		});
		expect(findMissionWaves("mvm_example_custom")).toBeUndefined();
		expect(answer.outcomes).toHaveLength(6);
	});

	test("Blitz is timed from its start wave", async () => {
		const blitzWaves = WAVES - 5 + 1;
		const wrong = await postRun(
			runBody(300_000, squadOf(ada), {
				splitsMs: evenSplits(WAVES, 300_000),
				startWave: 5,
				track: "blitz",
			})
		);
		expect(wrong.status).toBe(400);
		const answer = await run(300_000, squadOf(ada), {
			splitsMs: evenSplits(blitzWaves, 300_000),
			startWave: 5,
			track: "blitz",
		});
		expect(outcome(answer, ada.steamId, "any", "all").record).toBe(true);
	});

	test("the first clear sets the record and a repeat changes nothing", async () => {
		const body = runBody(600_000, squadOf(ada));
		const first = await postRun(body);
		expect(first.status).toBe(201);
		expect(first.data.runId).toBe("teufort-01:run-1");
		expect(first.data.accepted).toBe(true);
		// One merc, on "any", "solo" and "stock" (6 or fewer on RED), all
		// time and this season.
		expect(first.data.outcomes).toHaveLength(6);
		for (const entry of first.data.outcomes) {
			expect(entry).toMatchObject({
				finishers: 1,
				firstClear: true,
				improvedPersonalBest: true,
				personalBestGainMs: null,
				place: 1,
				record: true,
				recordGainMs: null,
				steamId: ada.steamId,
			});
		}
		expect(
			first.data.outcomes.map((entry) => `${entry.category}/${entry.period}`)
		).toEqual(
			["any", "solo", "stock"].flatMap((category) => [
				`${category}/all`,
				`${category}/${LAUNCH_SEASON}`,
			])
		);

		const pbs = database.documents("renown_timer_pbs");
		const feed = database.documents("renown_timer_feed");
		expect(pbs).toHaveLength(6);
		// A first clear is a record; the season board shows it as the record
		// too, so it is not also a season record.
		expect(feed.map((entry) => `${entry.kind}/${entry.category}`)).toEqual([
			"record/any",
			"record/solo",
			"record/stock",
		]);

		const repeat = await postRun(body);
		expect(repeat.status).toBe(202);
		expect(repeat.data).toEqual(first.data);
		expect(database.documents("renown_timer_pbs")).toEqual(pbs);
		expect(database.documents("renown_timer_feed")).toEqual(feed);
		expect(database.documents("renown_timed_runs")).toHaveLength(1);
	});

	test("a faster run improves the personal best and a slower one never overwrites it", async () => {
		await run(600_000, squadOf(ada));
		// Slower overall, but its first wave was the fastest yet.
		const slowerSplits = evenSplits(WAVES, 640_000);
		slowerSplits[0] = 50_000;
		const slower = await run(640_000, squadOf(ada), {
			splitsMs: slowerSplits,
		});
		expect(outcome(slower, ada.steamId, "any", "all")).toMatchObject({
			firstClear: false,
			improvedPersonalBest: false,
			personalBestGainMs: null,
			place: 1,
			record: false,
		});
		const pb = database
			.documents("renown_timer_pbs")
			.find(
				(doc) =>
					doc.steamId === ada.steamId &&
					doc.category === "any" &&
					doc.period === "all"
			);
		expect(pb).toMatchObject({ runId: "teufort-01:run-1", timeMs: 600_000 });
		// Best segments count every finish, PB or not.
		const segments = pb?.bestSegmentsMs as number[] | undefined;
		expect(segments?.[0]).toBe(50_000);
		expect(segments?.[1]).toBe(75_000);

		const faster = await run(580_000, squadOf(ada));
		expect(outcome(faster, ada.steamId, "any", "all")).toMatchObject({
			improvedPersonalBest: true,
			personalBestGainMs: 20_000,
			place: 1,
			record: true,
			recordGainMs: 20_000,
		});
		const feed = await getJson<{ entries: TimerFeedEntry[] }>(
			"/api/renown/timer/recent"
		);
		expect(feed.entries[0]).toMatchObject({
			category: "any",
			gainMs: 20_000,
			kind: "record",
			runId: "teufort-01:run-3",
			timeMs: 580_000,
			title: "Doe's Drill",
		});
	});

	test("a slower write never replaces a faster personal best stored meanwhile", async () => {
		await run(500_000, squadOf(ada));
		// This run reads no personal best yet, as if the 500 s run was
		// written while it was being judged.
		for (const doc of database.documents("renown_timer_pbs")) {
			staleBests.add(String(doc._id));
		}
		const answer = await run(550_000, squadOf(ada));
		expect(outcome(answer, ada.steamId, "any", "all").firstClear).toBe(true);
		const stored = database.documents("renown_timer_pbs");
		expect(stored).toHaveLength(6);
		for (const doc of stored) {
			expect(doc).toMatchObject({
				runId: "teufort-01:run-1",
				timeMs: 500_000,
			});
		}
		// The merc's place is that of the time that stayed.
		expect(outcome(answer, ada.steamId, "any", "all").place).toBe(1);
	});

	test("a tie keeps the older run on top", async () => {
		await run(600_000, squadOf(ada));
		const tie = await run(600_000, squadOf(ben));
		expect(outcome(tie, ben.steamId, "any", "all")).toMatchObject({
			finishers: 2,
			firstClear: true,
			place: 2,
			record: false,
			recordGainMs: null,
		});
		const board = await getJson<TimerBoard>(
			`/api/renown/timer/board?missionId=${MISSION}&track=mission`
		);
		expect(board.rows.map((row) => row.squad[0]?.steamId)).toEqual([
			ada.steamId,
			ben.steamId,
		]);
		expect(board.rows[1]?.gapMs).toBe(0);
	});

	test("season boards start over while all-time records stay", async () => {
		await run(500_000, squadOf(ada));
		useSeason(NEXT_SEASON);
		const answer = await run(600_000, squadOf(ben));
		expect(outcome(answer, ben.steamId, "any", "all")).toMatchObject({
			place: 2,
			record: false,
		});
		expect(outcome(answer, ben.steamId, "any", NEXT_SEASON)).toMatchObject({
			finishers: 1,
			place: 1,
			record: true,
		});
		const feed = await getJson<{ entries: TimerFeedEntry[] }>(
			"/api/renown/timer/recent?limit=50"
		);
		expect(
			feed.entries
				.filter((entry) => entry.runId === "teufort-01:run-2")
				.map((entry) => `${entry.kind}/${entry.category}`)
		).toEqual([
			"season-record/any",
			"season-record/solo",
			"season-record/stock",
		]);

		const seasonBoard = await getJson<TimerBoard>(
			`/api/renown/timer/board?missionId=${MISSION}&track=mission&period=${NEXT_SEASON}`
		);
		expect(seasonBoard.rows.map((row) => row.timeMs)).toEqual([600_000]);
		const allBoard = await getJson<TimerBoard>(
			`/api/renown/timer/board?missionId=${MISSION}&track=mission`
		);
		expect(allBoard.rows.map((row) => row.timeMs)).toEqual([500_000, 600_000]);
		const detail = await getJson<TimerRunDetail>(
			"/api/renown/timer/runs/teufort-01:run-2"
		);
		expect(detail.seasonId).toBe(NEXT_SEASON);
	});

	test("a merc who joined after the first wave gets no time", async () => {
		const answer = await run(600_000, [...squadOf(ada), lateJoiner(ben)]);
		expect(new Set(answer.outcomes.map((entry) => entry.steamId))).toEqual(
			new Set([ada.steamId])
		);
		// The squad class counts the mercs in from the start: a solo run.
		expect(new Set(answer.outcomes.map((entry) => entry.category))).toEqual(
			new Set(["any", "solo", "stock"])
		);
		expect(
			database
				.documents("renown_timer_pbs")
				.filter((doc) => doc.steamId === ben.steamId)
		).toHaveLength(0);
		const detail = await getJson<TimerRunDetail>(
			"/api/renown/timer/runs/teufort-01:run-1"
		);
		expect(detail.squad).toEqual([
			{
				classId: "soldier",
				displayName: ada.name,
				fromStart: true,
				steamId: ada.steamId,
			},
			{
				classId: "soldier",
				displayName: ben.name,
				fromStart: false,
				steamId: ben.steamId,
			},
		]);
	});

	test("a merc AFK for most of the run is listed, and the time is not theirs", async () => {
		const wave = { counts: false, of: 75, seconds: 60, wave: 2 };
		const lost = { counts: false, of: 600, seconds: 400, waves: [wave] };
		const brief = { counts: true, of: 600, seconds: 60, waves: [wave] };
		const [first, second] = squadOf(ada, ben) as [TimedRunMerc, TimedRunMerc];
		const answer = await run(600_000, [
			{ ...first, afk: brief },
			{ ...second, afk: lost },
		]);
		expect(new Set(answer.outcomes.map((entry) => entry.steamId))).toEqual(
			new Set([ada.steamId])
		);
		expect(
			new Set(database.documents("renown_timer_pbs").map((doc) => doc.steamId))
		).toEqual(new Set([ada.steamId]));
		const detail = await getJson<TimerRunDetail>(
			`/api/renown/timer/runs/${answer.runId}`
		);
		expect(detail.squad.map((merc) => merc.afk)).toEqual([brief, lost]);

		// Nobody left whose time it is, and time that cannot be.
		for (const afk of [lost, { ...brief, seconds: 601 }]) {
			const refused = await postRun(runBody(500_000, [{ ...first, afk }]));
			expect(refused.status).toBe(400);
		}
	});

	test("every run counts on any, its squad size class and its team class", async () => {
		const categories = (answer: TimerSubmitAnswer) => [
			...new Set(answer.outcomes.map((entry) => entry.category)),
		];
		expect(categories(await run(600_000, squadOf(ada, ben)))).toEqual([
			"any",
			"duo",
			"stock",
		]);
		const small = await run(600_000, squadOf(ada, ben, cy));
		expect(categories(small)).toEqual(["any", "small", "stock"]);
		// Three mercs, three boards, two periods.
		expect(small.outcomes).toHaveLength(18);
		expect(
			categories(await run(600_000, squadOf(ada, ben, cy, dee, eve)))
		).toEqual(["any", "full", "stock"]);
	});
});
