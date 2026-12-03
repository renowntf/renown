// Competitive stats, part 4: the leaderboards (Rating, DPM, HPM, tank DPM,
// robots per minute, K/D, wave win ratio, WAST, MVPs, clear streak; all
// classes or one class) and the class populations percentiles compare with.
// Entries have the shape of the other boards (rank, displayName, steamId,
// unit, value) plus the runs behind them. Keep this file the same in both
// worktrees.

import type { ClassPopulation } from "./competitive-answers";
import {
	careerRating,
	RATE_KEYS,
	RATING_DEFAULTS,
	type RatingBaselines,
	type RatingTuning,
	ratesOf,
	runRating,
} from "./competitive-rating";
import {
	type CompetitiveRun,
	comparable,
	formOf,
	mercWaves,
	ratio,
} from "./competitive-runs";

export const COMPETITIVE_BOARD_STATS = [
	{ id: "rating", label: "Renown Rating", places: 2, unit: "rating" },
	{ id: "dpm", label: "Damage per minute", places: 0, unit: "DPM" },
	{ id: "hpm", label: "Healing per minute", places: 0, unit: "HPM" },
	{
		id: "tankDpm",
		label: "Tank damage per minute",
		places: 0,
		unit: "tank DPM",
	},
	{ id: "rpm", label: "Robots per minute", places: 1, unit: "robots/min" },
	{ id: "kd", label: "K/D", places: 2, unit: "K/D" },
	{ id: "waveWinRatio", label: "Wave win ratio", places: 3, unit: "waves won" },
	{ id: "wast", label: "WAST", places: 3, unit: "WAST" },
	{ id: "mvps", label: "Wave MVPs", places: 0, unit: "MVPs" },
	{ id: "streak", label: "Best clear streak", places: 0, unit: "clears" },
] as const;
export type CompetitiveBoardStat =
	(typeof COMPETITIVE_BOARD_STATS)[number]["id"];

export function isCompetitiveBoardStat(
	value: unknown
): value is CompetitiveBoardStat {
	return COMPETITIVE_BOARD_STATS.some((stat) => stat.id === value);
}

export function competitiveBoardStat(id: CompetitiveBoardStat) {
	return (
		COMPETITIVE_BOARD_STATS.find((stat) => stat.id === id) ??
		COMPETITIVE_BOARD_STATS[0]
	);
}

export const COMPETITIVE_BOARD_SIZE = 50;

export interface CompetitiveBoardEntry {
	rank: number;
	displayName: string;
	steamId: string;
	unit: string;
	value: number;
	/** Runs behind the value (on the class, on a class board). */
	runs: number;
	classId: string | null;
}

export interface CompetitiveBoard {
	generatedAt: string;
	stat: CompetitiveBoardStat;
	/** The class the board is for; null for all classes. */
	classId: string | null;
	entries: CompetitiveBoardEntry[];
	/** True while the stat waits for the plugin's run report: no merc has it yet. */
	pending: boolean;
}

/** One merc's career numbers on a board: everything a board can rank. */
export interface MercCareer {
	steamId: string;
	displayName: string;
	classId: string | null;
	runs: number;
	values: Partial<Record<CompetitiveBoardStat, number>>;
}

/** Every merc's career from their runs (one class or all), Blitz left out. */
export function mercCareers(
	runs: readonly CompetitiveRun[],
	baselines: RatingBaselines,
	options: {
		classId?: string | null;
		mvps?: ReadonlyMap<string, number>;
		wast?: ReadonlyMap<string, number>;
		tuning?: RatingTuning;
	} = {}
): MercCareer[] {
	const tuning = options.tuning ?? RATING_DEFAULTS;
	const byMerc = new Map<string, CompetitiveRun[]>();
	for (const run of comparable(runs)) {
		if (options.classId && run.classId !== options.classId) {
			continue;
		}
		byMerc.set(run.steamId, [...(byMerc.get(run.steamId) ?? []), run]);
	}
	const careers: MercCareer[] = [];
	for (const [steamId, mine] of byMerc) {
		const values: MercCareer["values"] = {};
		const rating = careerRating(
			mine.map((run) => runRating(run, baselines, tuning)),
			tuning
		);
		if (rating !== null) {
			values.rating = rating;
		}
		if (mine.length >= tuning.minRuns) {
			const rates = ratesOf(mine);
			for (const key of ["dpm", "hpm", "tankDpm", "rpm", "kd"] as const) {
				const value = rates[key];
				if (value !== null) {
					values[key] = value;
				}
			}
			let attempted = 0;
			let cleared = 0;
			for (const run of mine) {
				const waves = mercWaves(run);
				attempted += waves.attempted;
				cleared += waves.cleared;
			}
			const waveWin = ratio(cleared, attempted);
			if (waveWin !== null) {
				values.waveWinRatio = waveWin;
			}
		}
		const streak = formOf(mine).bestStreak;
		if (streak > 0) {
			values.streak = streak;
		}
		const mvps = options.mvps?.get(steamId);
		if (mvps !== undefined && mvps > 0) {
			values.mvps = mvps;
		}
		const wast = options.wast?.get(steamId);
		if (wast !== undefined && mine.length >= tuning.minRuns) {
			values.wast = wast;
		}
		const newest = mine.slice().sort((a, b) => b.at.localeCompare(a.at))[0];
		careers.push({
			classId: options.classId ?? null,
			displayName: newest?.displayName ?? steamId,
			runs: mine.length,
			steamId,
			values,
		});
	}
	return careers;
}

/** The board for one stat: highest first, then more runs, then Steam id. */
export function competitiveBoard(
	careers: readonly MercCareer[],
	stat: CompetitiveBoardStat,
	classId: string | null,
	now: Date
): CompetitiveBoard {
	const { unit } = competitiveBoardStat(stat);
	const entries = careers
		.flatMap((career) => {
			const value = career.values[stat];
			return value === undefined ? [] : [{ career, value }];
		})
		.sort(
			(a, b) =>
				b.value - a.value ||
				b.career.runs - a.career.runs ||
				a.career.steamId.localeCompare(b.career.steamId)
		)
		.slice(0, COMPETITIVE_BOARD_SIZE)
		.map(({ career, value }, index) => ({
			classId: career.classId,
			displayName: career.displayName,
			rank: index + 1,
			runs: career.runs,
			steamId: career.steamId,
			unit,
			value,
		}));
	return {
		classId,
		entries,
		generatedAt: now.toISOString(),
		pending: (stat === "wast" || stat === "mvps") && entries.length === 0,
		stat,
	};
}

/**
 * Every merc's career rates and rating on one class, for percentiles: only
 * mercs with at least `minRuns` runs on the class count.
 */
export function classPopulation(
	runs: readonly CompetitiveRun[],
	classId: string,
	baselines: RatingBaselines,
	tuning: RatingTuning = RATING_DEFAULTS
): ClassPopulation {
	const byMerc = new Map<string, CompetitiveRun[]>();
	for (const run of comparable(runs)) {
		if (run.classId === classId) {
			byMerc.set(run.steamId, [...(byMerc.get(run.steamId) ?? []), run]);
		}
	}
	const population: ClassPopulation = {};
	for (const mine of byMerc.values()) {
		if (mine.length < tuning.minRuns) {
			continue;
		}
		const rates = ratesOf(mine);
		for (const key of RATE_KEYS) {
			const value = rates[key];
			if (value !== null) {
				population[key] = [...(population[key] ?? []), value];
			}
		}
		const rating = careerRating(
			mine.map((run) => runRating(run, baselines, tuning)),
			tuning
		);
		if (rating !== null) {
			population.rating = [...(population.rating ?? []), rating];
		}
	}
	return population;
}
