import { beforeEach, describe, expect, test } from "bun:test";
import type { TimerWaveRecords } from "@renown/game-data";

import {
	ada,
	ben,
	cy,
	getJson,
	LAUNCH_SEASON,
	lateJoiner,
	MISSION,
	request,
	run,
	squadOf,
	useTimerRoutes,
	WAVES,
} from "./timer-routes-harness";
import {
	bestWaves,
	countsOnCategory,
	forgetWaveRecords,
	runWaves,
	sumOfBestWaves,
} from "./timer-wave-records";

useTimerRoutes();
beforeEach(() => {
	forgetWaveRecords();
});

function stored(
	id: string,
	splitsMs: number[],
	finishedAt: string,
	startWave = 1
) {
	return { _id: id, finishedAt, splitsMs, startWave };
}

function wavesPath(fields: Record<string, string>): string {
	return `/api/renown/timer/wave-records?${new URLSearchParams(fields)}`;
}

describe("Wave records", () => {
	test("cumulative splits become each wave's own time", () => {
		const waves = runWaves(
			stored("a", [60_000, 150_000, 200_000], "2026-11-20T12:00:00.000Z")
		);
		expect(waves.map((entry) => [entry.wave, entry.segmentMs])).toEqual([
			[1, 60_000],
			[2, 90_000],
			[3, 50_000],
		]);
	});

	test("a Blitz run numbers its waves from its start wave", () => {
		const waves = runWaves(
			stored("b", [40_000, 100_000], "2026-11-20T12:00:00.000Z", 5)
		);
		expect(waves.map((entry) => [entry.wave, entry.segmentMs])).toEqual([
			[5, 40_000],
			[6, 60_000],
		]);
	});

	test("each wave keeps its fastest run, and a tie goes to the earlier run", () => {
		const runs = [
			stored("late", [50_000, 100_000, 140_000], "2026-11-20T12:05:00.000Z"),
			stored("early", [60_000, 110_000, 150_000], "2026-11-20T12:01:00.000Z"),
			stored("slow", [70_000, 140_000, 200_000], "2026-11-20T12:00:00.000Z"),
		];
		const best = bestWaves(runs);
		expect(
			best.map((entry) => [entry.wave, entry.segmentMs, entry.runId])
		).toEqual([
			[1, 50_000, "late"],
			// 50 s for both: the run finished first keeps it.
			[2, 50_000, "early"],
			[3, 40_000, "early"],
		]);
		expect(sumOfBestWaves(best, runs)).toBe(140_000);
		expect(sumOfBestWaves([], [])).toBeNull();
	});

	test("a squad size board counts only its runs", () => {
		const pair = { squad: squadOf(ada, ben) };
		const soloWithLate = { squad: [...squadOf(ada), lateJoiner(ben)] };
		expect(countsOnCategory(pair, "any")).toBe(true);
		expect(countsOnCategory(pair, "duo")).toBe(true);
		expect(countsOnCategory(pair, "solo")).toBe(false);
		expect(countsOnCategory(soloWithLate, "solo")).toBe(true);
	});

	test("the API answers each wave's record with its squad and run", async () => {
		const empty = await getJson<TimerWaveRecords>(
			wavesPath({ missionId: MISSION, track: "mission" })
		);
		expect(empty.waves).toEqual([]);
		expect(empty.sumOfBestMs).toBeNull();
		expect(empty.runs).toBe(0);

		// Ada is fast on the first wave, Ben and Cy on the rest.
		const fastStart = [
			20_000, 100_000, 180_000, 260_000, 340_000, 420_000, 500_000, 580_000,
		];
		const fastEnd = [
			40_000, 100_000, 160_000, 220_000, 280_000, 340_000, 400_000, 460_000,
		];
		await run(580_000, squadOf(ada), { splitsMs: fastStart });
		await run(460_000, squadOf(ben, cy), { splitsMs: fastEnd });

		const response = await request(
			wavesPath({ missionId: MISSION, track: "mission" })
		);
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toContain("public");
		const answer = (await response.json()) as TimerWaveRecords;
		expect(answer.runs).toBe(2);
		expect(answer.waves).toHaveLength(WAVES);
		expect(answer.waves[0]).toMatchObject({
			runId: "teufort-01:run-1",
			segmentMs: 20_000,
			wave: 1,
		});
		expect(answer.waves[0]?.squad.map((merc) => merc.displayName)).toEqual([
			"Example Runner 1",
		]);
		expect(answer.waves[1]).toMatchObject({
			runId: "teufort-01:run-2",
			segmentMs: 60_000,
		});
		expect(answer.sumOfBestMs).toBe(20_000 + 60_000 * 7);

		const duo = await getJson<TimerWaveRecords>(
			wavesPath({ category: "duo", missionId: MISSION, track: "mission" })
		);
		expect(duo.runs).toBe(1);
		expect(duo.waves[0]?.segmentMs).toBe(40_000);

		const blitz = await getJson<TimerWaveRecords>(
			wavesPath({ missionId: MISSION, track: "blitz" })
		);
		expect(blitz.waves).toEqual([]);
	});

	test("a new run shows at once, Blitz waves keep their numbers, seasons filter", async () => {
		const path = wavesPath({ missionId: MISSION, track: "blitz" });
		expect((await getJson<TimerWaveRecords>(path)).waves).toEqual([]);
		await run(240_000, squadOf(ada), {
			splitsMs: [60_000, 120_000, 180_000, 240_000],
			startWave: 5,
			track: "blitz",
		});
		const blitz = await getJson<TimerWaveRecords>(path);
		expect(blitz.waves.map((entry) => entry.wave)).toEqual([5, 6, 7, 8]);

		const season = await getJson<TimerWaveRecords>(
			wavesPath({ missionId: MISSION, period: LAUNCH_SEASON, track: "blitz" })
		);
		expect(season.runs).toBe(1);
		const other = await getJson<TimerWaveRecords>(
			wavesPath({ missionId: MISSION, period: "season-9", track: "blitz" })
		);
		expect(other.waves).toEqual([]);
	});

	test("a bad query is refused", async () => {
		const response = await request(
			wavesPath({ missionId: MISSION, track: "sideways" })
		);
		expect(response.status).toBe(400);
		const missing = await request(
			"/api/renown/timer/wave-records?track=mission"
		);
		expect(missing.status).toBe(400);
	});
});
