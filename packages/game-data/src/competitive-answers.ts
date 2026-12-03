// Competitive stats, part 3: what the API answers and how it is put
// together from runs (competitive-runs.ts) and ratings
// (competitive-rating.ts). The API builds these from stored runs; the site
// and its mock read the same shapes.
//
//   GET /api/renown/stats/competitive/player/:steamId   PlayerCompetitive
//   GET /api/renown/stats/competitive/mission/:id       MissionCompetitive
//   GET /api/renown/stats/competitive/map/:map          MissionCompetitive
//   GET /api/renown/stats/competitive/board?stat=&class= CompetitiveBoard
//
// Keep this file the same in both worktrees.

import {
	type CompetitiveRates,
	careerRating,
	LOWER_IS_BETTER,
	type Percentile,
	percentileOf,
	RATE_KEYS,
	type RateKey,
	RATING_DEFAULTS,
	type RatingBaselines,
	type RatingTuning,
	ratesOf,
	runRating,
} from "./competitive-rating";
import {
	type CompetitiveRun,
	comparable,
	type FirstTry,
	type Form,
	firstTryClears,
	formOf,
	groupRuns,
	hardestWave,
	mercWaves,
	missionDifficulty,
	ratio,
	SPLIT_KINDS,
	type SplitKind,
	type SquadRun,
	type TimedSplits,
	type WaveLine,
	waveLines,
	withWaveTimes,
} from "./competitive-runs";

export interface SplitLine {
	key: string;
	runs: number;
	clears: number;
	winRatio: number | null;
	wavesAttempted: number;
	wavesCleared: number;
	waveWinRatio: number | null;
	dpm: number | null;
	hpm: number | null;
	rating: number | null;
}

/** Stats the runs cannot tell yet: they wait for the plugin's run report. */
export type PendingStat = "firstTry" | "mvps" | "wast";

export interface PlayerCompetitive {
	generatedAt: string;
	steamId: string;
	displayName: string | null;
	runs: number;
	clears: number;
	winRatio: number | null;
	wavesAttempted: number;
	wavesCleared: number;
	waveWinRatio: number | null;
	/** Career Renown Rating; null below the minimum rated runs. */
	rating: number | null;
	ratedRuns: number;
	minRuns: number;
	form: Form;
	rates: CompetitiveRates;
	/** The class the percentiles compare on: the merc's most played. */
	percentileClass: string | null;
	percentiles: Partial<Record<RateKey | "rating", Percentile>>;
	splits: Record<SplitKind, SplitLine[]>;
	wast: number | null;
	mvps: number | null;
	firstTry: FirstTry;
	pending: PendingStat[];
}

export interface MercLine {
	steamId: string;
	displayName: string;
	classId: string | null;
	rating: number;
	runs: number;
}

export interface ClassLine {
	classId: string;
	runs: number;
	clears: number;
	winRatio: number | null;
	/** Share of the merc runs here played as the class. */
	share: number | null;
}

export interface MissionLine {
	missionId: string;
	difficulty: string;
	runs: number;
	clears: number;
	winRatio: number | null;
	hardestWave: number | null;
}

/** A mission's or a map's page: one answer shape for both scopes. */
export interface MissionCompetitive {
	generatedAt: string;
	scope: "map" | "mission";
	id: string;
	map: string | null;
	runs: number;
	clears: number;
	winRatio: number | null;
	averageClearSeconds: number | null;
	bestClearSeconds: number | null;
	firstTry: FirstTry;
	/** Mission scope: every wave. Map scope: none (see missions). */
	waves: WaveLine[];
	hardestWave: WaveLine | null;
	/** Map scope: its missions, most runs first. */
	missions: MissionLine[];
	/** Best career rating here, at least the minimum runs. */
	topMercs: MercLine[];
	/** Most played first. */
	classes: ClassLine[];
}

export const TOP_MERC_LIMIT = 10;

function mean(values: readonly number[]): number | null {
	return values.length > 0
		? values.reduce((sum, value) => sum + value, 0) / values.length
		: null;
}

function round2(value: number | null): number | null {
	return value === null ? null : Math.round(value * 100) / 100;
}

/** One split line from a group of a merc's runs. */
export function splitLine(
	key: string,
	runs: readonly CompetitiveRun[],
	ratingOf: (run: CompetitiveRun) => number | null
): SplitLine {
	const counted = comparable(runs);
	const blitzOnly = counted.length === 0;
	const used = blitzOnly ? runs : counted;
	let attempted = 0;
	let cleared = 0;
	for (const run of used) {
		const waves = mercWaves(run);
		attempted += waves.attempted;
		cleared += waves.cleared;
	}
	const clears = used.filter((run) => run.completed).length;
	const rates = ratesOf(counted);
	const ratings = counted
		.map(ratingOf)
		.filter((rating): rating is number => rating !== null);
	return {
		clears,
		dpm: rates.dpm,
		hpm: rates.hpm,
		key,
		rating: round2(mean(ratings)),
		runs: used.length,
		waveWinRatio: ratio(cleared, attempted),
		wavesAttempted: attempted,
		wavesCleared: cleared,
		winRatio: ratio(clears, used.length),
	};
}

/** The class a merc played most (by runs, Blitz left out). */
export function mainClass(runs: readonly CompetitiveRun[]): string | null {
	const counts = new Map<string, number>();
	for (const run of comparable(runs)) {
		if (run.classId) {
			counts.set(run.classId, (counts.get(run.classId) ?? 0) + 1);
		}
	}
	return (
		[...counts.entries()].sort(
			(a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
		)[0]?.[0] ?? null
	);
}

/** Everyone's career numbers on one class, for percentiles. */
export type ClassPopulation = Partial<Record<RateKey | "rating", number[]>>;

export interface PlayerInput {
	steamId: string;
	runs: readonly CompetitiveRun[];
	baselines: RatingBaselines;
	/** By class id: every merc's career numbers on that class. */
	population?: Readonly<Record<string, ClassPopulation>>;
	wast?: number | null;
	mvps?: number | null;
	tuning?: RatingTuning;
	now: Date;
}

export function playerCompetitive(input: PlayerInput): PlayerCompetitive {
	const tuning = input.tuning ?? RATING_DEFAULTS;
	const ratings = new Map<string, number | null>();
	const ratingOf = (run: CompetitiveRun) => {
		if (!ratings.has(run.key)) {
			ratings.set(run.key, runRating(run, input.baselines, tuning));
		}
		return ratings.get(run.key) ?? null;
	};
	const counted = comparable(input.runs);
	const overall = splitLine(
		"all",
		input.runs.filter((run) => run.playlist !== "blitz"),
		ratingOf
	);
	const runRatings = counted.map(ratingOf);
	const rating = careerRating(runRatings, tuning);
	const rates = ratesOf(counted);
	const percentileClass = mainClass(counted);
	const population = percentileClass
		? input.population?.[percentileClass]
		: undefined;
	const onClass = counted.filter((run) => run.classId === percentileClass);
	const classRates = ratesOf(onClass);
	const classRating = careerRating(onClass.map(ratingOf), tuning);
	const percentiles: PlayerCompetitive["percentiles"] = {};
	for (const key of [...RATE_KEYS, "rating"] as const) {
		const value = key === "rating" ? classRating : classRates[key];
		const others = population?.[key];
		if (value !== null && others && others.length > 0) {
			const standing = percentileOf(
				value,
				others,
				key !== "rating" && LOWER_IS_BETTER.has(key)
			);
			if (standing) {
				percentiles[key] = standing;
			}
		}
	}
	const splits = Object.fromEntries(
		SPLIT_KINDS.map((kind) => [
			kind,
			[...groupRuns(input.runs, kind).entries()].map(([key, runs]) =>
				splitLine(key, runs, ratingOf)
			),
		])
	) as Record<SplitKind, SplitLine[]>;
	const firstTry = firstTryClears(
		counted.map((run) => ({
			completed: run.completed,
			playlist: run.playlist,
			wavesLost: run.counts.wavesLost ?? null,
		}))
	);
	const wast = input.wast ?? null;
	const mvps = input.mvps ?? null;
	const pending: PendingStat[] = [];
	if (firstTry.rate === null) {
		pending.push("firstTry");
	}
	if (mvps === null) {
		pending.push("mvps");
	}
	if (wast === null) {
		pending.push("wast");
	}
	return {
		clears: overall.clears,
		displayName:
			input.runs.slice().sort((a, b) => b.at.localeCompare(a.at))[0]
				?.displayName ?? null,
		firstTry,
		form: formOf(input.runs, ratingOf),
		generatedAt: input.now.toISOString(),
		minRuns: tuning.minRuns,
		mvps,
		pending,
		percentileClass,
		percentiles,
		rates,
		ratedRuns: runRatings.filter((value) => value !== null).length,
		rating,
		runs: overall.runs,
		splits,
		steamId: input.steamId,
		waveWinRatio: overall.waveWinRatio,
		wavesAttempted: overall.wavesAttempted,
		wavesCleared: overall.wavesCleared,
		wast,
		winRatio: overall.winRatio,
	};
}

export interface MissionInput {
	scope: "map" | "mission";
	id: string;
	map: string | null;
	/** Runs with every merc folded in. */
	squadRuns: readonly SquadRun[];
	/** Every merc's part in those runs. */
	mercRuns: readonly CompetitiveRun[];
	baselines: RatingBaselines;
	timed?: readonly TimedSplits[];
	/** The mission's wave count, when the catalog knows it. */
	waves?: number;
	tuning?: RatingTuning;
	now: Date;
}

/** Top rated mercs: career rating over their runs here, at least minRuns rated. */
export function topMercs(
	runs: readonly CompetitiveRun[],
	baselines: RatingBaselines,
	tuning: RatingTuning = RATING_DEFAULTS
): MercLine[] {
	const byMerc = new Map<string, CompetitiveRun[]>();
	for (const run of comparable(runs)) {
		byMerc.set(run.steamId, [...(byMerc.get(run.steamId) ?? []), run]);
	}
	const lines: MercLine[] = [];
	for (const [steamId, mine] of byMerc) {
		const rating = careerRating(
			mine.map((run) => runRating(run, baselines, tuning)),
			tuning
		);
		if (rating === null) {
			continue;
		}
		const newest = mine.slice().sort((a, b) => b.at.localeCompare(a.at))[0];
		lines.push({
			classId: mainClass(mine),
			displayName: newest?.displayName ?? steamId,
			rating,
			runs: mine.length,
			steamId,
		});
	}
	return lines
		.sort(
			(a, b) =>
				b.rating - a.rating ||
				b.runs - a.runs ||
				a.steamId.localeCompare(b.steamId)
		)
		.slice(0, TOP_MERC_LIMIT);
}

export function classLines(runs: readonly CompetitiveRun[]): ClassLine[] {
	const counted = comparable(runs).filter((run) => run.classId !== null);
	const byClass = new Map<string, CompetitiveRun[]>();
	for (const run of counted) {
		const classId = run.classId ?? "";
		byClass.set(classId, [...(byClass.get(classId) ?? []), run]);
	}
	return [...byClass.entries()]
		.map(([classId, mine]) => {
			const clears = mine.filter((run) => run.completed).length;
			return {
				classId,
				clears,
				runs: mine.length,
				share: ratio(mine.length, counted.length),
				winRatio: ratio(clears, mine.length),
			};
		})
		.sort((a, b) => b.runs - a.runs || a.classId.localeCompare(b.classId));
}

export function missionCompetitive(input: MissionInput): MissionCompetitive {
	const counted = comparable(input.squadRuns);
	const clears = counted.filter((run) => run.completed);
	const times = clears
		.map((run) => run.seconds)
		.filter((seconds) => seconds > 0);
	const waves =
		input.scope === "mission"
			? withWaveTimes(
					waveLines(input.squadRuns, input.waves),
					input.timed ?? []
				)
			: [];
	const byMission = new Map<string, SquadRun[]>();
	if (input.scope === "map") {
		for (const run of counted) {
			byMission.set(run.missionId, [
				...(byMission.get(run.missionId) ?? []),
				run,
			]);
		}
	}
	const missions: MissionLine[] = [...byMission.entries()]
		.map(([missionId, runs]) => {
			const won = runs.filter((run) => run.completed).length;
			return {
				clears: won,
				difficulty: missionDifficulty(missionId),
				hardestWave: hardestWave(waveLines(runs))?.wave ?? null,
				missionId,
				runs: runs.length,
				winRatio: ratio(won, runs.length),
			};
		})
		.sort((a, b) => b.runs - a.runs || a.missionId.localeCompare(b.missionId));
	const average = mean(times);
	return {
		averageClearSeconds: average === null ? null : Math.round(average),
		bestClearSeconds: times.length > 0 ? Math.min(...times) : null,
		classes: classLines(input.mercRuns),
		clears: clears.length,
		firstTry: firstTryClears(counted),
		generatedAt: input.now.toISOString(),
		hardestWave: hardestWave(waves),
		id: input.id,
		map: input.map,
		missions,
		runs: counted.length,
		scope: input.scope,
		topMercs: topMercs(input.mercRuns, input.baselines, input.tuning),
		waves,
		winRatio: ratio(clears.length, counted.length),
	};
}
