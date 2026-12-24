import { describe, expect, test } from "bun:test";

import {
	compareTimedRuns,
	formatRunTime,
	formatTimeDelta,
	holdsRunTime,
	judgeTimedRun,
	lostTriesLabel,
	mergeBestSegments,
	splitDeltas,
	sumOfBest,
	TIMER_CATEGORY_LABELS,
	type TimedRunSubmission,
	timedRunFinishers,
	timedRunProblem,
	timerCategoriesForSquad,
	timerPoints,
	timerSizeCategory,
	timerTierForPlace,
	timerTrackForPlaylist,
	waveSegments,
} from "../src/timer";

// Example data only: the mercs and runs below are made up.

function run(overrides: Partial<TimedRunSubmission> = {}): TimedRunSubmission {
	return {
		durationMs: 90_000,
		finishedAt: "2026-11-28T10:00:00.000Z",
		mapId: "mvm_decoy",
		missionId: "mvm_decoy_advanced",
		runId: "run-1",
		serverId: "missions-chicago",
		splitsMs: [30_000, 60_000, 90_000],
		squad: [
			{
				className: "medic",
				displayName: "Example Medic",
				fromStart: true,
				steamId: "76561198000000001",
			},
		],
		startWave: 1,
		track: "mission",
		...overrides,
	};
}

describe("formatting", () => {
	test("reads like a timer server", () => {
		expect(formatRunTime(0)).toBe("0:00.000");
		expect(formatRunTime(1_294_567)).toBe("21:34.567");
		expect(formatRunTime(3_723_004)).toBe("1:02:03.004");
		expect(formatTimeDelta(-1234)).toBe("-0:01.234");
		expect(formatTimeDelta(61_000)).toBe("+1:01.000");
		expect(formatTimeDelta(0)).toBe("±0:00.000");
	});

	test("names the lost tries of a run, and none for a clean one", () => {
		expect(lostTriesLabel(undefined)).toBeNull();
		expect(lostTriesLabel(0)).toBeNull();
		expect(lostTriesLabel(1)).toBe("1 lost try");
		expect(lostTriesLabel(3)).toBe("3 lost tries");
	});
});

describe("tracks and squad sizes", () => {
	test("maps playlists to tracks and leaves Expeditions untimed", () => {
		expect(timerTrackForPlaylist("missions")).toBe("mission");
		expect(timerTrackForPlaylist(undefined)).toBe("mission");
		expect(timerTrackForPlaylist("blitz")).toBe("blitz");
		expect(timerTrackForPlaylist("elite")).toBe("elite");
		expect(timerTrackForPlaylist("expeditions")).toBeNull();
	});

	test("puts every run on any and its size class", () => {
		expect(timerSizeCategory(1)).toBe("solo");
		expect(timerSizeCategory(2)).toBe("duo");
		expect(timerSizeCategory(4)).toBe("small");
		expect(timerSizeCategory(6)).toBe("full");
		expect(timerCategoriesForSquad(3)).toEqual(["any", "small", "stock"]);
	});

	test("puts a Big Squad run on the 7 to 10 board", () => {
		expect(timerCategoriesForSquad(6)).toEqual(["any", "full", "stock"]);
		expect(timerCategoriesForSquad(10)).toEqual(["any", "full", "big"]);
		// Seven on RED at the peak, five who finished from the start.
		expect(timerCategoriesForSquad(5, 7)).toEqual(["any", "full", "big"]);
		expect(timerCategoriesForSquad(2, 6)).toEqual(["any", "duo", "stock"]);
		expect(TIMER_CATEGORY_LABELS.stock).toBe("6 or fewer");
		expect(TIMER_CATEGORY_LABELS.big).toBe("7 to 10");
	});
});

describe("run checks", () => {
	test("accepts a clean run", () => {
		expect(timedRunProblem(run(), 3)).toBeNull();
	});

	test("refuses a wave cleared too fast", () => {
		expect(
			timedRunProblem(run({ splitsMs: [30_000, 31_000, 90_000] }), 3)
		).toMatch(/faster/);
	});

	test("an invalid run may hold skipped waves, but no wave before the last", () => {
		const invalid = { reason: "skipped", wave: 2 } as const;
		const skipped = { invalid, splitsMs: [30_000, 30_000, 90_000] };
		expect(timedRunProblem(run(skipped), 3)).toBeNull();
		expect(timedRunProblem(run({ ...skipped, invalid: undefined }), 3)).toMatch(
			/faster/
		);
		expect(
			timedRunProblem(run({ invalid, splitsMs: [40_000, 30_000, 90_000] }), 3)
		).not.toBeNull();
	});

	test("refuses splits that do not end at the run time", () => {
		expect(timedRunProblem(run({ durationMs: 95_000 }))).toMatch(/last split/);
	});

	test("refuses a split count that does not fit the route", () => {
		expect(timedRunProblem(run(), 7)).toMatch(/waves/);
	});

	test("refuses a run nobody played from the start", () => {
		const late = run().squad.map((merc) => ({ ...merc, fromStart: false }));
		expect(timedRunProblem(run({ squad: late }))).toMatch(/start/);
	});

	test("refuses a merc listed twice", () => {
		const merc = run().squad[0];
		if (!merc) {
			throw new Error("example run has a merc");
		}
		expect(timedRunProblem(run({ squad: [merc, merc] }))).toMatch(/twice/);
	});

	test("only mercs in from the start finish", () => {
		const squad = [
			...run().squad,
			{
				className: "heavy",
				displayName: "Late Heavy",
				fromStart: false,
				steamId: "76561198000000002",
			},
		];
		expect(timedRunFinishers({ squad }).map((m) => m.displayName)).toEqual([
			"Example Medic",
		]);
	});
});

describe("splits", () => {
	test("segments, deltas and sum of best", () => {
		expect(waveSegments([30_000, 70_000, 90_000])).toEqual([
			30_000, 40_000, 20_000,
		]);
		expect(splitDeltas([30_000, 70_000], [31_000])).toEqual([-1000, null]);
		const best = mergeBestSegments(
			[25_000, 45_000, 25_000],
			[30_000, 70_000, 90_000]
		);
		expect(best).toEqual([25_000, 40_000, 20_000]);
		expect(sumOfBest(best)).toBe(85_000);
		expect(mergeBestSegments(null, [10_000, 30_000])).toEqual([10_000, 20_000]);
	});
});

describe("records", () => {
	test("a first clear on an empty board is a record", () => {
		expect(
			judgeTimedRun(90_000, { personalBestMs: null, recordMs: null })
		).toEqual({
			firstClear: true,
			improvedPersonalBest: true,
			personalBestGainMs: null,
			record: true,
			recordGainMs: null,
		});
	});

	test("a faster time beats the personal best and the record", () => {
		const judged = judgeTimedRun(80_000, {
			personalBestMs: 95_000,
			recordMs: 85_000,
		});
		expect(judged.improvedPersonalBest).toBe(true);
		expect(judged.personalBestGainMs).toBe(15_000);
		expect(judged.record).toBe(true);
		expect(judged.recordGainMs).toBe(5000);
	});

	test("a tie keeps the older record and personal best", () => {
		const judged = judgeTimedRun(85_000, {
			personalBestMs: 85_000,
			recordMs: 85_000,
		});
		expect(judged.improvedPersonalBest).toBe(false);
		expect(judged.record).toBe(false);
	});

	test("board order puts the older run first on a tie", () => {
		const older = { finishedAt: "2026-11-01T00:00:00.000Z", timeMs: 5 };
		const newer = { finishedAt: "2026-11-02T00:00:00.000Z", timeMs: 5 };
		expect([newer, older].sort(compareTimedRuns)).toEqual([older, newer]);
	});
});

describe("points and rank titles", () => {
	test("the top place earns the most and points shrink down the board", () => {
		expect(timerPoints(1, 1, 7)).toBe(70 + 100 + 200);
		expect(timerPoints(1, 50, 7)).toBeGreaterThan(timerPoints(2, 50, 7));
		expect(timerPoints(50, 50, 7)).toBe(70);
		expect(timerPoints(11, 50, 7)).toBe(Math.round(70 + (100 * 39) / 49));
		expect(timerPoints(0, 50, 7)).toBe(0);
	});

	test("titles follow TF2 qualities from the top down", () => {
		expect(timerTierForPlace(1, 1000).id).toBe("collectors");
		expect(timerTierForPlace(10, 1000).id).toBe("unusual");
		expect(timerTierForPlace(50, 1000).id).toBe("strange");
		expect(timerTierForPlace(150, 1000).id).toBe("genuine");
		expect(timerTierForPlace(350, 1000).id).toBe("vintage");
		expect(timerTierForPlace(700, 1000).id).toBe("unique");
		expect(timerTierForPlace(701, 1000).id).toBe("normal");
		expect(timerTierForPlace(2, 3).id).toBe("vintage");
	});
});

describe("a merc who was AFK", () => {
	const [medic] = run().squad;
	if (!medic) {
		throw new Error("The example run has no merc");
	}
	const part = { of: 90, seconds: 60, waves: [] };
	const away = { ...medic, afk: { ...part, counts: false } };
	const other = { ...medic, steamId: "76561198000000002" };

	test("holds the time unless the run does not count for them", () => {
		expect(holdsRunTime(medic)).toBe(true);
		expect(holdsRunTime({ ...medic, afk: { ...part, counts: true } })).toBe(
			true
		);
		expect(holdsRunTime(away)).toBe(false);
		expect(holdsRunTime({ ...medic, fromStart: false })).toBe(false);
	});

	test("stays in the squad while the rest get the time", () => {
		const squad = [away, other];
		expect(timedRunProblem(run({ squad }))).toBeNull();
		expect(timedRunFinishers({ squad })).toEqual([other]);
		expect(timedRunProblem(run({ squad: [away] }))).toBe(
			"Everyone in from the start was AFK for most of the run"
		);
	});

	test("a wave they were AFK in is no best of theirs", () => {
		expect(mergeBestSegments([20, 20, 20], [10, 20, 30], [0])).toEqual([
			20, 10, 10,
		]);
		// With no earlier time the wave still needs one.
		expect(mergeBestSegments(null, [10, 20, 30], [0])).toEqual([10, 10, 10]);
	});
});
