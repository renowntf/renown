import { describe, expect, test } from "bun:test";

import { parseBoardRow, parseTimerPlayer } from "./timer-parse";
import {
	markSegments,
	parseWaveRecords,
	waveRecordsPath,
	wavesOf,
} from "./timer-waves";

// Example data only: the mercs and runs are made up.

const merc = {
	displayName: "Example Runner",
	fromStart: true,
	steamId: "76561198000001001",
};

function record(wave: number, segmentMs: number, runId: string) {
	return {
		finishedAt: "2026-11-20T12:00:00.000Z",
		runId,
		segmentMs,
		squad: [merc],
		wave,
	};
}

describe("wave records", () => {
	test("an answer parses, waves in order, bad rows dropped", () => {
		const parsed = parseWaveRecords({
			category: "duo",
			missionId: "mvm_decoy",
			period: "season-1",
			runs: 3,
			sumOfBestMs: 150_000,
			track: "blitz",
			waves: [
				record(6, 60_000, "b"),
				record(5, 40_000, "a"),
				{ runId: "", segmentMs: 1, wave: 7 },
				"not a wave",
			],
		});
		expect(parsed).toMatchObject({
			category: "duo",
			missionId: "mvm_decoy",
			period: "season-1",
			runs: 3,
			sumOfBestMs: 150_000,
			track: "blitz",
		});
		expect(parsed?.waves.map((entry) => entry.wave)).toEqual([5, 6]);
		expect(parsed?.waves[0]?.squad[0]?.displayName).toBe("Example Runner");
	});

	test("a board with no runs has no sum and no waves", () => {
		const parsed = parseWaveRecords({ sumOfBestMs: 0, waves: [] });
		expect(parsed?.waves).toEqual([]);
		expect(parsed?.sumOfBestMs).toBeNull();
		expect(parseWaveRecords(null)).toBeNull();
		expect(parseWaveRecords({ waves: "none" })).toBeNull();
	});

	test("board rows and personal bests carry their start wave", () => {
		const row = {
			place: 1,
			runId: "a",
			splitsMs: [40_000],
			squad: [merc],
			timeMs: 40_000,
		};
		expect(parseBoardRow({ ...row, startWave: 5 })?.startWave).toBe(5);
		// An older API sends none: the run started at wave 1.
		expect(parseBoardRow(row)?.startWave).toBe(1);
		// Lost tries read the same way: none from an older API.
		expect(parseBoardRow({ ...row, lostTries: 2 })?.lostTries).toBe(2);
		expect(parseBoardRow(row)?.lostTries).toBe(0);
		const player = parseTimerPlayer({
			personalBests: [
				{ missionId: "mvm_decoy", runId: "a", startWave: 3, timeMs: 40_000 },
			],
			steamId: merc.steamId,
		});
		expect(player?.personalBests[0]?.startWave).toBe(3);
	});

	test("the read carries the board's mission, track, size and period", () => {
		expect(waveRecordsPath("mvm_decoy", "blitz", "any", "all")).toBe(
			"/wave-records?category=any&missionId=mvm_decoy&period=all&track=blitz"
		);
	});
});

describe("segment marking", () => {
	const records = [
		record(1, 50_000, "fast-start"),
		record(2, 40_000, "mine"),
		record(3, 45_000, "other"),
	];

	test("each segment shows its gap, and the run's own records are marked", () => {
		const marked = markSegments(
			{ runId: "mine", splitsMs: [60_000, 100_000, 150_000] },
			records
		);
		expect(marked).toEqual([
			{
				gapMs: 10_000,
				isRecord: false,
				recordMs: 50_000,
				segmentMs: 60_000,
				wave: 1,
			},
			{
				gapMs: 0,
				isRecord: true,
				recordMs: 40_000,
				segmentMs: 40_000,
				wave: 2,
			},
			{
				gapMs: 5000,
				isRecord: false,
				recordMs: 45_000,
				segmentMs: 50_000,
				wave: 3,
			},
		]);
	});

	test("a tie with the record is not the record: the earlier run holds it", () => {
		const [first] = markSegments(
			{ runId: "later", splitsMs: [50_000] },
			records
		);
		expect(first).toMatchObject({ gapMs: 0, isRecord: false });
	});

	test("a Blitz run lines up from its start wave", () => {
		const marked = markSegments(
			{ runId: "mine", splitsMs: [40_000, 90_000], startWave: 2 },
			records
		);
		expect(marked.map((entry) => [entry.wave, entry.isRecord])).toEqual([
			[2, true],
			[3, false],
		]);
	});

	test("with no wave records, segments still show, with no gap", () => {
		const marked = markSegments({ runId: "x", splitsMs: [30_000] }, null);
		expect(marked).toEqual([
			{
				gapMs: null,
				isRecord: false,
				recordMs: null,
				segmentMs: 30_000,
				wave: 1,
			},
		]);
	});

	test("the columns are every wave any run played", () => {
		expect(
			wavesOf([{ splitsMs: [1, 2, 3] }, { splitsMs: [1, 2], startWave: 3 }])
		).toEqual([1, 2, 3, 4]);
		expect(wavesOf([])).toEqual([]);
	});
});
