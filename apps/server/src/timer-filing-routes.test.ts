import { beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import type { TimerBoard, TimerWaveRecords } from "@renown/game-data";

import {
	database,
	getJson,
	lateJoiner,
	MISSION,
	mercs,
	outcome,
	postRun,
	run,
	runBody,
	setSession,
	request,
	squadOf,
	useTimerRoutes,
} from "./timer-routes-harness";
import { forgetWaveRecords } from "./timer-wave-records";

// Which boards a timed run is filed on: the team class by everyone on RED,
// and the season by the moment the run was finished. Example data only: the
// mercs and runs are made up.

useTimerRoutes();
beforeEach(() => {
	forgetWaveRecords();
});

const TIME = 900_000;
const [leader] = mercs;
/** Six in from the start and two who joined later: eight on RED. */
const BIG = [
	...squadOf(...mercs.slice(0, 6)),
	...mercs.slice(6, 8).map(lateJoiner),
];

const query = (category: string) =>
	new URLSearchParams({ category, missionId: MISSION, track: "mission" });
const times = async (category: string) =>
	(
		await getJson<TimerBoard>(`/api/renown/timer/board?${query(category)}`)
	).rows.map((row) => row.timeMs);
const waveRuns = async (category: string) =>
	(
		await getJson<TimerWaveRecords>(
			`/api/renown/timer/wave-records?${query(category)}`
		)
	).runs;

describe("The team class of a timed run", () => {
	test("eight on RED is a Big Squad run, six of them in from the start or not", async () => {
		await run(TIME, BIG);
		expect(await times("big")).toEqual([TIME]);
		expect(await times("stock")).toEqual([]);
		// The size class stays that of the mercs who hold the time.
		expect(await times("full")).toEqual([TIME]);
		expect([await waveRuns("big"), await waveRuns("stock")]).toEqual([1, 0]);
	});

	test("the most mercs on RED a game server names picks it as well", async () => {
		await run(TIME, squadOf(...mercs.slice(0, 5)), { squadSize: 9 });
		expect(await times("big")).toEqual([TIME]);
		expect(await times("stock")).toEqual([]);
		const refused = await postRun(
			runBody(TIME, squadOf(...mercs.slice(0, 5)), { squadSize: 11 })
		);
		expect(refused.status).toBe(400);
	});

	test("six or fewer on RED stay on the 6 or fewer board", async () => {
		await run(TIME, [
			...squadOf(...mercs.slice(0, 5)),
			...mercs.slice(5, 6).map(lateJoiner),
		]);
		expect(await times("stock")).toEqual([TIME]);
		expect(await times("big")).toEqual([]);
	});

	test("a Big Squad run marked invalid leaves its board, and comes back", async () => {
		const { runId } = await run(TIME, BIG);
		setSession({
			user: { id: "timer-mod", image: null, name: "Example mod", role: "mod" },
		} as never);
		const mark = (valid: boolean) =>
			request(`/api/renown/timer/runs/${encodeURIComponent(runId)}/validity`, {
				body: JSON.stringify({ reason: "Example check", valid }),
				headers: { "content-type": "application/json" },
				method: "POST",
			});
		expect((await mark(false)).status).toBe(200);
		expect(await times("big")).toEqual([]);
		expect((await mark(true)).status).toBe(200);
		expect(await times("big")).toEqual([TIME]);
		expect(await times("stock")).toEqual([]);
	});

	test("a run stored before the count was kept stays where it was", async () => {
		await run(TIME, BIG);
		const [saved] = database.documents("renown_timed_runs");
		const { mostOnRed, ...older } = saved as Record<string, unknown>;
		expect(mostOnRed).toBe(8);
		database.seed("renown_timed_runs", [older]);
		forgetWaveRecords();
		expect([await waveRuns("big"), await waveRuns("stock")]).toEqual([0, 1]);
	});
});

describe("The season of a timed run", () => {
	const finish = async (finishedAt: string, arrives: string) => {
		const body = runBody(TIME, squadOf(...mercs.slice(0, 1)), { finishedAt });
		setSystemTime(new Date(arrives));
		return (await postRun(body)).data;
	};
	const steamId = leader?.steamId ?? "";

	test("a run finished in the last minute counts in that season", async () => {
		const answer = await finish(
			"2027-01-15T23:59:00.000Z",
			"2027-01-16T00:01:00.000Z"
		);
		expect(outcome(answer, steamId, "any", "season-1").place).toBe(1);
		expect(answer.outcomes.map((entry) => entry.period)).not.toContain(
			"season-2"
		);
	});

	test("the first run after the change opens the new season", async () => {
		const answer = await finish(
			"2027-01-16T00:00:30.000Z",
			"2027-01-16T00:01:00.000Z"
		);
		expect(outcome(answer, steamId, "any", "season-2").place).toBe(1);
	});
});
