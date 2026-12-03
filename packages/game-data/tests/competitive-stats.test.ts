import { describe, expect, test } from "bun:test";

import {
	type CompetitiveRun,
	careerDelta,
	careerRating,
	classPopulation,
	competitiveBoard,
	componentScore,
	firstTryClears,
	formOf,
	hardestWave,
	mercCareers,
	mercWaves,
	missionCompetitive,
	missionDifficulty,
	percentileOf,
	playerCompetitive,
	playlistOf,
	RATING_DEFAULTS,
	ratesOf,
	ratingBaselines,
	runRating,
	type SquadRun,
	squadSizeOf,
	wastOf,
	waveLines,
	waveMvps,
	withWaveTimes,
} from "../src/index";

let serial = 0;
function run(fields: Partial<CompetitiveRun> = {}): CompetitiveRun {
	serial += 1;
	return {
		at: `2026-11-${String(10 + (serial % 18)).padStart(2, "0")}T10:00:00.000Z`,
		classId: "soldier",
		completed: true,
		counts: {},
		damage: 60_000,
		difficulty: "advanced",
		displayName: "Merc",
		healing: 0,
		key: `s:run-${serial}`,
		map: "mvm_decoy",
		missionId: "mvm_decoy_advanced",
		playlist: "missions",
		robots: 120,
		seconds: 1200,
		squad: 6,
		squadCompleted: true,
		steamId: "76561198000000001",
		wave: 7,
		wavesCleared: 7,
		...fields,
	};
}

function squad(fields: Partial<SquadRun> = {}): SquadRun {
	serial += 1;
	return {
		completed: true,
		firstWave: 1,
		key: `s:sq-${serial}`,
		map: "mvm_decoy",
		missionId: "mvm_decoy_advanced",
		playlist: "missions",
		seconds: 1500,
		wave: 7,
		wavesLost: null,
		...fields,
	};
}

describe("competitive runs", () => {
	test("difficulty, playlist and squad size", () => {
		expect(missionDifficulty("mvm_decoy_advanced")).toBe("advanced");
		expect(missionDifficulty("mvm_decoy_advanced-pop")).toBe("advanced");
		expect(missionDifficulty("some_workshop_pop")).toBe("other");
		expect(playlistOf("elite", "rift")).toBe("elite");
		expect(playlistOf(null, "expedition")).toBe("expeditions");
		expect(playlistOf(undefined, "rift")).toBe("missions");
		expect([1, 2, 3, 4, 6].map(squadSizeOf)).toEqual([
			"solo",
			"small",
			"small",
			"full",
			"full",
		]);
	});

	test("career deltas give a run's counts and refuse what cannot be one run", () => {
		const before = { bossDamage: 1000, deaths: 3, kills: 10, wavesCleared: 20 };
		const after = { bossDamage: 6000, deaths: 5, kills: 70, wavesCleared: 27 };
		expect(careerDelta(before, after, 7)).toEqual({
			deaths: 2,
			kills: 60,
			tankDamage: 5000,
		});
		expect(careerDelta(null, after, 7)).toBeNull();
		expect(careerDelta(after, before, 7)).toBeNull();
		// Fifteen waves between two runs of seven: another run came between.
		expect(careerDelta(before, { ...after, wavesCleared: 35 }, 7)).toBeNull();
	});

	test("a merc's waves: a lost run lost one, a cleared one none, a reported count wins", () => {
		expect(mercWaves(run({ wavesCleared: 7 }))).toEqual({
			attempted: 7,
			cleared: 7,
		});
		expect(
			mercWaves(
				run({ completed: false, squadCompleted: false, wavesCleared: 3 })
			)
		).toEqual({ attempted: 4, cleared: 3 });
		// Left early while the squad went on to clear: nothing lost.
		expect(
			mercWaves(
				run({ completed: false, squadCompleted: true, wavesCleared: 2 })
			)
		).toEqual({ attempted: 2, cleared: 2 });
		expect(
			mercWaves(run({ counts: { wavesLost: 2 }, wavesCleared: 7 }))
		).toEqual({ attempted: 9, cleared: 7 });
	});

	test("wave lines count each run once per wave; Blitz stays out", () => {
		const lines = waveLines(
			[
				squad(),
				squad({ completed: false, wave: 3 }),
				squad({ completed: false, wave: 3 }),
				squad({ completed: false, firstWave: 3, wave: 4 }),
				squad({ completed: false, playlist: "blitz", wave: 1 }),
			],
			7
		);
		expect(lines).toHaveLength(7);
		expect(lines[0]).toMatchObject({
			cleared: 3,
			reached: 3,
			wave: 1,
			winRatio: 1,
		});
		expect(lines[2]).toMatchObject({
			cleared: 2,
			reached: 4,
			wave: 3,
			winRatio: 0.5,
		});
		expect(lines[3]).toMatchObject({
			cleared: 1,
			reached: 2,
			wave: 4,
			winRatio: 0.5,
		});
		expect(lines[6]).toMatchObject({ cleared: 1, reached: 1, wave: 7 });
		expect(waveLines([])).toEqual([]);
	});

	test("the hardest wave is the lowest win ratio with enough runs, the later on a tie", () => {
		const runs = [
			...Array.from({ length: 6 }, () => squad({ completed: false, wave: 2 })),
			...Array.from({ length: 6 }, () => squad({ completed: false, wave: 5 })),
			...Array.from({ length: 2 }, () =>
				squad({ completed: false, firstWave: 6, wave: 6 })
			),
		];
		const lines = waveLines(runs, 7);
		expect(hardestWave(lines)?.wave).toBe(5);
		expect(hardestWave(lines, 100)).toBeNull();
	});

	test("wave times from timed splits", () => {
		const lines = withWaveTimes(waveLines([squad({ wave: 3 })], 3), [
			{ splitsMs: [60_000, 150_000, 270_000], startWave: 1 },
			{ splitsMs: [80_000, 150_000, 250_000], startWave: 1 },
		]);
		expect(lines[0]).toMatchObject({
			averageSeconds: 70,
			bestSeconds: 60,
			timedRuns: 2,
		});
		expect(lines[1]).toMatchObject({ averageSeconds: 80, bestSeconds: 70 });
		expect(lines[2]).toMatchObject({ averageSeconds: 110, bestSeconds: 100 });
	});

	test("first try clears wait for lost waves", () => {
		expect(firstTryClears([squad(), squad()]).rate).toBeNull();
		const known = firstTryClears([
			squad({ wavesLost: 0 }),
			squad({ wavesLost: 1 }),
			squad({ completed: false, wavesLost: 1 }),
			squad({ wavesLost: 0 }),
			squad({ playlist: "blitz", wavesLost: 0 }),
		]);
		expect(known).toEqual({ firstTry: 2, rate: 0.5, runs: 4 });
	});

	test("form: the last ten, the current and the best clear streak", () => {
		const day = (d: number) =>
			`2026-11-${String(d).padStart(2, "0")}T00:00:00.000Z`;
		const results = [true, true, false, true, true, true, false, true, true];
		const runs = results.map((completed, index) =>
			run({ at: day(index + 1), completed, squadCompleted: completed })
		);
		const form = formOf(runs);
		expect(form.currentStreak).toBe(2);
		expect(form.bestStreak).toBe(3);
		expect(form.last.map((dot) => dot.cleared)).toEqual([...results].reverse());
		expect(formOf([])).toEqual({ bestStreak: 0, currentStreak: 0, last: [] });
	});
});

describe("competitive rates and rating", () => {
	test("rates per minute and per wave; Blitz and missing counts stay out", () => {
		const rates = ratesOf([
			run({
				counts: {
					assists: 4,
					credits: 3500,
					deaths: 2,
					kills: 40,
					tankDamage: 20_000,
				},
				damage: 60_000,
				seconds: 600,
				wavesCleared: 7,
			}),
			run({ damage: 30_000, seconds: 600 }),
			run({ damage: 999_999, playlist: "blitz", seconds: 60 }),
		]);
		expect(rates.dpm).toBe(4500);
		expect(rates.tankDpm).toBe(2000);
		expect(rates.kd).toBe(20);
		expect(rates.kad).toBe(22);
		expect(rates.deathsPerWave).toBe(0.29);
		expect(rates.creditsPerWave).toBe(500);
		expect(rates.hpm).toBe(0);
		expect(rates.damageTakenPm).toBeNull();
		expect(ratesOf([]).dpm).toBeNull();
	});

	test("the average merc rates 1.00 and the rating is class aware", () => {
		const soldiers = [run({ damage: 40_000 }), run({ damage: 80_000 })];
		const medics = [
			run({ classId: "medic", damage: 2_000, healing: 60_000 }),
			run({ classId: "medic", damage: 2_000, healing: 60_000 }),
		];
		const tuning = {
			baselineRuns: 1,
			cap: 3,
			engineer: [1, 0, 0, 0, 0, 0, 0],
			fighter: [1, 0, 0, 0, 0, 0, 0],
			medic: [0, 0, 0, 1, 0, 0, 0],
			minRuns: 3,
		};
		const baselines = ratingBaselines([...soldiers, ...medics]);
		expect(runRating(soldiers[0]!, baselines, tuning)).toBe(0.67);
		expect(runRating(soldiers[1]!, baselines, tuning)).toBe(1.33);
		// A Medic with little damage but average healing is an average Medic.
		expect(runRating(medics[0]!, baselines, tuning)).toBe(1);
		expect(runRating(run({ playlist: "blitz" }), baselines, tuning)).toBeNull();
	});

	test("components drop out when not reported, and scores are capped", () => {
		const baselines = ratingBaselines([
			run({ counts: { deaths: 7 } }),
			run({ counts: { deaths: 7 } }),
		]);
		const tuning = {
			baselineRuns: 1,
			cap: 3,
			engineer: [0, 0, 0, 0, 1, 0, 0],
			fighter: [1, 0, 0, 0, 1, 0, 0],
			medic: [0, 0, 0, 0, 1, 0, 0],
			minRuns: 3,
		};
		// No deaths reported: only damage counts.
		expect(runRating(run({ damage: 120_000 }), baselines, tuning)).toBe(2);
		expect(componentScore("damage", 100, 10, 3)).toBe(3);
		expect(componentScore("survival", 0, 1, 3)).toBe(3);
		expect(componentScore("survival", 1, 1, 3)).toBe(1);
	});

	test("a career rating needs three rated runs", () => {
		expect(careerRating([1.2, null, 0.8])).toBeNull();
		expect(careerRating([1.2, 1, 0.8])).toBe(1);
		expect(careerRating([])).toBeNull();
	});

	test("WAST and wave MVPs", () => {
		const wave = (fields: Partial<Parameters<typeof wastOf>[0][number]>) => ({
			assists: 0,
			damage: 0,
			deaths: 1,
			healing: 0,
			kills: 0,
			robots: 0,
			seconds: 60,
			support: 0,
			tankDamage: 0,
			wave: 1,
			...fields,
		});
		expect(
			wastOf([
				wave({ kills: 2 }),
				wave({}),
				wave({ deaths: 0 }),
				wave({ support: 1 }),
			])
		).toBe(0.75);
		expect(wastOf([])).toBeNull();
		// Each wave is rated against its class's average run (3000 damage or
		// healing a minute here).
		const baselines = ratingBaselines([
			run({ classId: "soldier" }),
			run({ classId: "heavy" }),
			run({ classId: "medic", healing: 60_000 }),
		]);
		const tuning = { ...RATING_DEFAULTS, baselineRuns: 1 };
		const mvps = waveMvps(
			[
				{
					classId: "soldier",
					difficulty: "advanced",
					log: [wave({ damage: 9000 }), wave({ damage: 1000, wave: 2 })],
					steamId: "a",
				},
				{
					classId: "heavy",
					difficulty: "advanced",
					log: [wave({ damage: 3000 }), wave({ damage: 8000, wave: 2 })],
					steamId: "b",
				},
				{
					classId: "medic",
					difficulty: "advanced",
					log: [wave({ healing: 9000 }), wave({ healing: 100, wave: 2 })],
					steamId: "c",
				},
			],
			baselines,
			tuning
		);
		expect(mvps.get(1)).toBe("c");
		expect(mvps.get(2)).toBe("b");
	});

	test("percentiles", () => {
		const population = Array.from({ length: 100 }, (_, index) => index + 1);
		expect(percentileOf(100, population)).toEqual({
			of: 100,
			tier: "Top 1%",
			top: 1,
		});
		expect(percentileOf(92, population)?.tier).toBe("Top 10%");
		expect(percentileOf(10, population)).toEqual({
			of: 100,
			tier: null,
			top: 91,
		});
		expect(percentileOf(1, population, true)?.top).toBe(1);
		expect(percentileOf(5, [])).toBeNull();
	});
});

describe("competitive answers", () => {
	test("a merc with no runs", () => {
		const answer = playerCompetitive({
			baselines: ratingBaselines([]),
			now: new Date(0),
			runs: [],
			steamId: "76561198000000001",
		});
		expect(answer).toMatchObject({
			clears: 0,
			rating: null,
			runs: 0,
			waveWinRatio: null,
			winRatio: null,
		});
		expect(answer.pending).toEqual(["firstTry", "mvps", "wast"]);
		expect(answer.splits.class).toEqual([]);
	});

	test("a merc's answer: Blitz is its own playlist line and out of the rest", () => {
		const runs = [
			run({ completed: false, squadCompleted: false, wavesCleared: 3 }),
			run(),
			run({ classId: "medic", damage: 1000, healing: 50_000 }),
			run({ playlist: "blitz" }),
		];
		const answer = playerCompetitive({
			baselines: ratingBaselines(runs),
			now: new Date(0),
			runs,
			steamId: "76561198000000001",
		});
		expect(answer.runs).toBe(3);
		expect(answer.clears).toBe(2);
		expect(answer.winRatio).toBe(0.667);
		expect(answer.wavesAttempted).toBe(18);
		expect(answer.splits.playlist.map((line) => line.key)).toEqual([
			"missions",
			"blitz",
		]);
		expect(answer.splits.class.map((line) => line.key)).toEqual([
			"soldier",
			"medic",
		]);
		expect(answer.percentileClass).toBe("soldier");
	});

	test("mission and map pages, boards and populations", () => {
		const mercRuns = [1, 2, 3, 4].flatMap((n) =>
			[0, 1, 2].map(() =>
				run({
					damage: n * 20_000,
					displayName: `Merc ${n}`,
					steamId: `7656119800000000${n}`,
				})
			)
		);
		const baselines = ratingBaselines(mercRuns);
		const page = missionCompetitive({
			baselines,
			id: "mvm_decoy_advanced",
			map: "mvm_decoy",
			mercRuns,
			now: new Date(0),
			scope: "mission",
			squadRuns: [
				squad(),
				squad({ completed: false, seconds: 600, wave: 4 }),
				squad({ playlist: "blitz" }),
			],
			waves: 7,
		});
		expect(page).toMatchObject({
			averageClearSeconds: 1500,
			clears: 1,
			runs: 2,
			winRatio: 0.5,
		});
		expect(page.waves).toHaveLength(7);
		expect(page.topMercs[0]?.displayName).toBe("Merc 4");
		expect(page.classes).toEqual([
			{ classId: "soldier", clears: 12, runs: 12, share: 1, winRatio: 1 },
		]);
		const map = missionCompetitive({
			baselines,
			id: "mvm_decoy",
			map: "mvm_decoy",
			mercRuns,
			now: new Date(0),
			scope: "map",
			squadRuns: [squad()],
		});
		expect(map.waves).toEqual([]);
		expect(map.missions[0]).toMatchObject({
			difficulty: "advanced",
			missionId: "mvm_decoy_advanced",
			runs: 1,
		});

		const careers = mercCareers(mercRuns, baselines);
		const board = competitiveBoard(careers, "dpm", null, new Date(0));
		expect(board.entries.map((entry) => entry.value)).toEqual([
			4000, 3000, 2000, 1000,
		]);
		expect(board.entries[0]).toMatchObject({ rank: 1, runs: 3, unit: "DPM" });
		expect(competitiveBoard(careers, "wast", null, new Date(0)).pending).toBe(
			true
		);
		expect(
			competitiveBoard(
				mercCareers(mercRuns, baselines, { classId: "medic" }),
				"rating",
				"medic",
				new Date(0)
			).entries
		).toEqual([]);
		expect(classPopulation(mercRuns, "soldier", baselines).dpm).toEqual([
			1000, 2000, 3000, 4000,
		]);
	});
});
