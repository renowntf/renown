import { describe, expect, test } from "bun:test";
import {
	parseAdminOverview,
	type TimedRunMerc,
	type TimerBoard,
	type TimerInvalidRuns,
	type TimerPlayer,
	type TimerRunDetail,
	type TimerWaveRecords,
} from "@renown/game-data";

import { interruptedDb } from "./test-helpers/interrupted-db";
import { forgetWaveRecords } from "./timer-wave-records";
import {
	ada,
	ben,
	cy,
	database,
	evenSplits,
	getJson,
	lateJoiner,
	MISSION,
	postRun,
	request,
	run,
	runBody,
	setSession,
	squadOf,
	useTimerRoutes,
	WAVES,
} from "./timer-routes-harness";

// Runs that do not count: saved with the reason, off every board, and staff
// marking a saved run. Example data only: the mercs and runs are made up.

useTimerRoutes();

// After the harness, which mocks what these load.
const { markTimedRun } = await import("./timer-invalid");

const CASH = { reason: "cash", wave: 3 };
const BOARD = `/api/renown/timer/board?missionId=${MISSION}&track=mission`;
const LIST = `/api/renown/timer/invalid?missionId=${MISSION}&track=mission`;
const FAST = 1_200_000;
const SLOW = 1_500_000;

const signIn = (role: "admin" | "mod" | "user") =>
	setSession({
		user: { id: `timer-${role}`, image: null, name: `Example ${role}`, role },
	} as never);

function mark(runId: string, body: unknown) {
	return request(
		`/api/renown/timer/runs/${encodeURIComponent(runId)}/validity`,
		{
			body: JSON.stringify(body),
			headers: { "content-type": "application/json" },
			method: "POST",
		}
	);
}

const detail = (runId: string) =>
	getJson<TimerRunDetail>(
		`/api/renown/timer/runs/${encodeURIComponent(runId)}`
	);

const times = async () => {
	const board = await getJson<TimerBoard>(BOARD);
	return board.rows.map((row) => row.timeMs);
};

describe("A run sent as invalid", () => {
	test("is saved with its reason and changes no board, best or record", async () => {
		await run(SLOW, squadOf(ada, ben));
		const before = {
			feed: database.documents("renown_timer_feed"),
			pbs: database.documents("renown_timer_pbs"),
		};
		const answer = await run(FAST, squadOf(ada, ben), { invalid: CASH });
		expect(answer.outcomes).toEqual([]);
		expect(answer.invalid).toEqual({ reason: "cash", wave: 3 });
		expect(database.documents("renown_timer_feed")).toEqual(before.feed);
		expect(database.documents("renown_timer_pbs")).toEqual(before.pbs);
		expect(await times()).toEqual([SLOW]);

		const page = await detail(answer.runId);
		expect(page.invalid).toEqual({ reason: "cash", wave: 3 });
		expect(page.place).toBeNull();
		expect(page.timeMs).toBe(FAST);
		expect(page.splitsMs).toHaveLength(WAVES);
		expect(page.record?.timeMs).toBe(SLOW);

		const list = await getJson<TimerInvalidRuns>(LIST);
		expect(list.total).toBe(1);
		expect(list.rows[0]).toMatchObject({
			invalid: CASH,
			runId: answer.runId,
			timeMs: FAST,
		});
	});

	test("sets no wave record", async () => {
		await run(SLOW, squadOf(ada));
		await run(FAST, squadOf(ada), { invalid: CASH });
		forgetWaveRecords();
		const waves = await getJson<TimerWaveRecords>(
			`/api/renown/timer/wave-records?missionId=${MISSION}&track=mission`
		);
		expect(waves.runs).toBe(1);
		expect(waves.sumOfBestMs).toBe(SLOW);
	});

	test("may hold skipped waves, which a run that counts may not", async () => {
		const splitsMs = evenSplits(WAVES, FAST);
		splitsMs[3] = splitsMs[2] as number;
		const refused = await postRun(runBody(FAST, squadOf(ada), { splitsMs }));
		expect(refused.status).toBe(400);
		const kept = await postRun(
			runBody(FAST, squadOf(ada), {
				invalid: { reason: "skipped", wave: 4 },
				splitsMs,
			})
		);
		expect(kept.status).toBe(201);
	});

	test("sent again answers the same, and an unknown reason is refused", async () => {
		const body = runBody(FAST, squadOf(ada), { invalid: CASH });
		expect((await postRun(body)).status).toBe(201);
		const again = await postRun(body);
		expect(again.status).toBe(202);
		expect(again.data.invalid).toEqual({ reason: "cash", wave: 3 });
		for (const invalid of [{ reason: "luck", wave: 1 }, { reason: "cash" }]) {
			const answer = await postRun(runBody(FAST, squadOf(ada), { invalid }));
			expect(answer.status).toBe(400);
		}
	});

	test("lists by squad size and season, and never a run that counts", async () => {
		await run(SLOW, squadOf(cy));
		await run(FAST, squadOf(ada, ben), { invalid: CASH });
		const total = async (query: string) =>
			(await getJson<TimerInvalidRuns>(`${LIST}${query}`)).total;
		expect(await total("")).toBe(1);
		expect(await total("&category=duo")).toBe(1);
		expect(await total("&category=solo")).toBe(0);
		expect(await total("&period=season-9")).toBe(0);
	});
});

describe("Staff marking a saved run", () => {
	test("invalid: the older best, the board and the feed come back", async () => {
		const older = await run(SLOW, squadOf(ada, ben));
		const cheated = await run(FAST, squadOf(ada, ben, cy));
		expect(await times()).toEqual([FAST]);
		signIn("mod");
		const answer = await mark(cheated.runId, {
			reason: "Example reason",
			valid: false,
		});
		expect(answer.status).toBe(200);
		expect(await answer.json()).toEqual({
			invalid: { reason: "staff", wave: 0 },
		});
		setSession(null);
		expect(await times()).toEqual([SLOW]);
		expect((await detail(older.runId)).place).toBe(1);
		expect((await detail(cheated.runId)).place).toBeNull();
		expect(
			database
				.documents("renown_timer_feed")
				.filter((entry) => entry.runId === cheated.runId)
		).toEqual([]);
		// A merc whose only run it was holds nothing any more.
		expect(
			database
				.documents("renown_timer_pbs")
				.filter((entry) => entry.steamId === cy.steamId)
		).toEqual([]);
		const best = await getJson<TimerPlayer>(
			`/api/renown/timer/players/${ada.steamId}`
		);
		expect(best.personalBests.every((pb) => pb.timeMs === SLOW)).toBe(true);
		expect(best.personalBests[0]?.bestSegmentsMs).toEqual(
			evenSplits(WAVES, SLOW).map(
				(split, index, all) => split - (all[index - 1] ?? 0)
			)
		);
	});

	test("invalid: a wave the merc was AFK for is still no best of theirs", async () => {
		await run(SLOW, squadOf(ada));
		// The second wave went fast while Ada was away.
		const splitsMs = evenSplits(WAVES, SLOW - 100_000);
		splitsMs[1] = (splitsMs[0] ?? 0) + 60_000;
		const [merc] = squadOf(ada);
		const away = { counts: false, of: 60, seconds: 50, wave: 2 };
		await run(
			SLOW - 100_000,
			[
				{
					...(merc as TimedRunMerc),
					afk: { counts: true, of: 1400, seconds: 50, waves: [away] },
				},
			],
			{ splitsMs }
		);
		const best = async () => {
			const player = await getJson<TimerPlayer>(
				`/api/renown/timer/players/${ada.steamId}`
			);
			return player.personalBests.map((pb) => pb.bestSegmentsMs);
		};
		const before = await best();
		expect(before[0]?.[1]).toBe(SLOW / WAVES);
		const marked = await run(SLOW + 100_000, squadOf(ada));
		signIn("mod");
		await mark(marked.runId, { reason: "Example reason", valid: false });
		setSession(null);
		expect(await best()).toEqual(before);
	});

	test("valid again: everything stands as if it was never marked", async () => {
		await run(SLOW, squadOf(ada, ben));
		const fast = await run(FAST, [...squadOf(ada, ben), lateJoiner(cy)]);
		const state = () => ({
			feed: [...database.documents("renown_timer_feed")].sort((a, b) =>
				String(a._id).localeCompare(String(b._id))
			),
			pbs: database
				.documents("renown_timer_pbs")
				.map(({ updatedAt: _updatedAt, ...pb }) => pb)
				.sort((a, b) => String(a._id).localeCompare(String(b._id))),
		});
		const before = state();
		signIn("admin");
		await mark(fast.runId, { reason: "Example reason", valid: false });
		const back = await mark(fast.runId, {
			reason: "Example mistake",
			valid: true,
		});
		expect(await back.json()).toEqual({ invalid: null });
		expect(state()).toEqual(before);
		expect((await detail(fast.runId)).invalid).toBeUndefined();
		expect((await getJson<TimerInvalidRuns>(LIST)).total).toBe(0);
	});

	test("a run the server marked can be made valid, and then counts", async () => {
		const cheated = await run(FAST, squadOf(ada), { invalid: CASH });
		signIn("mod");
		await mark(cheated.runId, { reason: "Example mistake", valid: true });
		expect(await times()).toEqual([FAST]);
		expect((await detail(cheated.runId)).place).toBe(1);
	});

	test("keeps a faster run that is saved while the bests are rebuilt", async () => {
		await run(SLOW, squadOf(ada));
		const cheated = await run(SLOW - 60_000, squadOf(ada));
		const between = interruptedDb(
			database,
			"renown_timer_pbs",
			1,
			() => run(FAST, squadOf(ada)),
			"replaceOne"
		);
		await markTimedRun(
			between,
			cheated.runId,
			{ reason: "Example reason", valid: false },
			{ id: "timer-mod", name: "Example mod", role: "mod" },
			new Date()
		);
		expect(await times()).toEqual([FAST]);
	});

	test("every change is in the staff log once, with who and why", async () => {
		const marked = await run(FAST, squadOf(ada));
		signIn("mod");
		await mark(marked.runId, { reason: "  Example reason ", valid: false });
		await mark(marked.runId, { reason: "Again", valid: false });
		expect(database.documents("renown_timer_mod_log")).toHaveLength(1);
		const response = await request("/api/renown/admin/overview");
		const overview = parseAdminOverview(await response.json());
		expect(overview?.runs).toHaveLength(1);
		expect(overview?.actions[0]).toMatchObject({
			by: "Example mod",
			label: "Marked a run invalid",
			reason: "Example reason",
		});
	});

	test("is refused for everyone else, with no reason and for no run", async () => {
		const kept = await run(FAST, squadOf(ada));
		const body = { reason: "Example reason", valid: false };
		expect((await mark(kept.runId, body)).status).toBe(403);
		signIn("user");
		expect((await mark(kept.runId, body)).status).toBe(403);
		signIn("mod");
		expect((await mark(kept.runId, { ...body, reason: " " })).status).toBe(400);
		expect((await mark("teufort-01:run-none", body)).status).toBe(404);
		expect(await times()).toEqual([FAST]);
		expect(database.documents("renown_timer_mod_log")).toEqual([]);
	});
});
