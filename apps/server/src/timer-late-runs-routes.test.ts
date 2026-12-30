import { describe, expect, test } from "bun:test";
import type { TimerBoard, TimerSubmitAnswer } from "@renown/game-data";

import {
	ada,
	appDb,
	ben,
	clock,
	cy,
	database,
	getJson,
	MISSION,
	outcome,
	postRun,
	run,
	runBody,
	squadOf,
	useTimerRoutes,
} from "./timer-routes-harness";

const { judgeLateRuns } = await import("./timer-late-runs");

// Runs that were saved and then not judged, because the first try stopped
// half way. Example data only: the mercs and runs are made up.

useTimerRoutes();

const BOARD = `/api/renown/timer/board?missionId=${MISSION}&track=mission`;
const FAST = 1_200_000;
const SLOW = 1_500_000;
const RUNS = "renown_timed_runs";
const PBS = "renown_timer_pbs";
const FEED = "renown_timer_feed";

function rows(name: string) {
	return [...database.documents(name)].sort((a, b) =>
		String(a._id).localeCompare(String(b._id))
	);
}

const state = () => ({ feed: rows(FEED), pbs: rows(PBS), runs: rows(RUNS) });
type State = ReturnType<typeof state>;

function put(name: string, documents: ReturnType<typeof rows>): void {
	database.clear(name);
	database.seed(name, documents);
}

const setRun = (runId: string, fields: Record<string, unknown>) =>
	database.collection(RUNS).updateOne({ _id: runId }, { $set: fields });

/**
 * A run by Ada and Ben that stopped half way: saved, its bests written on the
 * all-time boards only, and one of its feed entries. Ada had an older time.
 */
async function stoppedRun(): Promise<{
	after: State;
	answer: TimerSubmitAnswer;
	body: Record<string, unknown>;
}> {
	await run(SLOW, squadOf(ada));
	const before = state();
	const body = runBody(FAST, squadOf(ada, ben));
	const { data: answer } = await postRun(body);
	const after = state();
	const allTime = (pb: { _id?: unknown }) => String(pb._id).endsWith(":all");
	put(PBS, [
		...after.pbs.filter(allTime),
		...before.pbs.filter((pb) => !allTime(pb)),
	]);
	put(FEED, [
		...before.feed,
		...after.feed.filter((entry) => entry._id === `${answer.runId}:any:all`),
	]);
	await setRun(answer.runId, { outcomes: null });
	return { after, answer, body };
}

const minutesOn = (minutes: number) => new Date(clock + minutes * 60_000);

describe("A run that was saved and not judged", () => {
	test("is judged when it is sent again, as if it never stopped", async () => {
		const { after, answer, body } = await stoppedRun();
		const again = await postRun(body);
		expect(again.status).toBe(202);
		// Its own best, written before it stopped, is not the time it beat.
		expect(outcome(again.data, ada.steamId, "any", "all")).toMatchObject({
			firstClear: false,
			personalBestGainMs: SLOW - FAST,
			place: 1,
			record: true,
			recordGainMs: SLOW - FAST,
		});
		expect(again.data).toEqual(answer);
		expect(state()).toEqual(after);
	});

	test("is judged by the check after five minutes, once", async () => {
		const { after } = await stoppedRun();
		const stopped = state();
		expect(await judgeLateRuns(appDb, minutesOn(4))).toBe(0);
		expect(state()).toEqual(stopped);
		expect(await judgeLateRuns(appDb, minutesOn(6))).toBe(0);
		expect(state()).toEqual(after);
		expect(await judgeLateRuns(appDb, minutesOn(7))).toBe(0);
		expect(state()).toEqual(after);
	});

	test("judged twice, as by two servers at once, writes the same", async () => {
		const { after, answer } = await stoppedRun();
		await judgeLateRuns(appDb, minutesOn(6));
		await setRun(answer.runId, { outcomes: null });
		await judgeLateRuns(appDb, minutesOn(6));
		expect(state()).toEqual(after);
	});

	test("keeps its record of that day after a faster run", async () => {
		const first = await run(SLOW, squadOf(ada));
		database.clear(PBS);
		database.clear(FEED);
		await setRun(first.runId, { outcomes: null });
		await run(FAST, squadOf(cy));
		await judgeLateRuns(appDb, minutesOn(6));
		const board = await getJson<TimerBoard>(BOARD);
		expect(board.rows.map((row) => row.timeMs)).toEqual([FAST, SLOW]);
		const saved = rows(RUNS).find((entry) => entry._id === first.runId);
		expect(
			outcome(saved as unknown as TimerSubmitAnswer, ada.steamId, "any", "all")
		).toMatchObject({ firstClear: true, place: 2, record: true });
		expect(
			rows(FEED)
				.filter((entry) => entry.runId === first.runId)
				.map((entry) => entry.kind)
		).toEqual(["record", "record", "record"]);
	});

	test("stays off the boards when it does not count", async () => {
		const marked = await run(FAST, squadOf(ada));
		database.clear(PBS);
		database.clear(FEED);
		await setRun(marked.runId, {
			invalid: { reason: "staff", wave: 0 },
			outcomes: null,
		});
		await judgeLateRuns(appDb, minutesOn(6));
		expect(rows(PBS)).toEqual([]);
		expect(rows(FEED)).toEqual([]);
	});
});
