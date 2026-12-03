// Competitive stats, part 2: per minute rates, ratios, the Renown Rating,
// WAST, wave MVPs and percentiles. The runs are in competitive-runs.ts.
// Keep this file the same in both worktrees.

import {
	type CompetitiveDifficulty,
	type CompetitiveRun,
	comparable,
	mercWaves,
	ratio,
} from "./competitive-runs";

/* Rates ----------------------------------------------------------------- */

export const RATE_KEYS = [
	"dpm",
	"tankDpm",
	"hpm",
	"damageTakenPm",
	"rpm",
	"creditsPerWave",
	"kd",
	"kad",
	"deathsPerWave",
	"revivesPerWave",
] as const;
export type RateKey = (typeof RATE_KEYS)[number];
export type CompetitiveRates = Record<RateKey, number | null>;

/** Rates where a lower number is the better one. */
export const LOWER_IS_BETTER: ReadonlySet<RateKey> = new Set([
	"damageTakenPm",
	"deathsPerWave",
]);

function round(value: number, places: number): number {
	const scale = 10 ** places;
	return Math.round(value * scale) / scale;
}

function per(total: number, over: number, places = 1): number | null {
	return over > 0 ? round(total / over, places) : null;
}

/**
 * Career (or one run's) rates over the runs given, Blitz left out. Each rate
 * reads only the runs that report what it needs, so a run from before a
 * count was tracked does not pull it down.
 *   DPM = damage / minutes; tank DPM, HPM, damage taken per minute and robots
 *   per minute the same; credits per wave = credits / waves played;
 *   K/D = kills / deaths; KA/D = (kills + assists) / deaths (deaths of 0 count
 *   as 1); deaths and revives per wave = count / waves played.
 */
export function ratesOf(runs: readonly CompetitiveRun[]): CompetitiveRates {
	const sums = {
		assists: [0, 0],
		credits: [0, 0],
		damage: [0, 0],
		damageTaken: [0, 0],
		deaths: [0, 0],
		healing: [0, 0],
		kills: [0, 0],
		revives: [0, 0],
		robots: [0, 0],
		tankDamage: [0, 0],
	} as Record<string, [number, number]>;
	let kdDeaths = 0;
	let kdKills = 0;
	let kdAssists = 0;
	let kdRuns = 0;
	const add = (
		name: string,
		value: number | null | undefined,
		over: number
	) => {
		const sum = sums[name];
		if (sum && typeof value === "number" && over > 0) {
			sum[0] += value;
			sum[1] += over;
		}
	};
	for (const run of comparable(runs)) {
		const minutes = run.seconds / 60;
		if (minutes < 0.5) {
			continue;
		}
		const waves = mercWaves(run).attempted;
		add("damage", run.damage, minutes);
		add("healing", run.healing, minutes);
		add("robots", run.robots, minutes);
		add("tankDamage", run.counts.tankDamage, minutes);
		add("damageTaken", run.counts.damageTaken, minutes);
		add("credits", run.counts.credits, waves);
		add("deaths", run.counts.deaths, waves);
		add("revives", run.counts.revives, waves);
		if (
			typeof run.counts.kills === "number" &&
			typeof run.counts.deaths === "number"
		) {
			kdKills += run.counts.kills;
			kdDeaths += run.counts.deaths;
			kdAssists += run.counts.assists ?? 0;
			kdRuns += 1;
		}
	}
	const rateOf = (name: string, places = 0) => {
		const [total, over] = sums[name] ?? [0, 0];
		return per(total, over, places);
	};
	return {
		creditsPerWave: rateOf("credits"),
		damageTakenPm: rateOf("damageTaken"),
		deathsPerWave: rateOf("deaths", 2),
		dpm: rateOf("damage"),
		hpm: rateOf("healing"),
		kad:
			kdRuns > 0
				? round((kdKills + kdAssists) / Math.max(1, kdDeaths), 2)
				: null,
		kd: kdRuns > 0 ? round(kdKills / Math.max(1, kdDeaths), 2) : null,
		revivesPerWave: rateOf("revives", 2),
		rpm: rateOf("robots", 1),
		tankDpm: rateOf("tankDamage"),
	};
}

/* The Renown Rating ----------------------------------------------------- */

export const RATING_COMPONENTS = [
	"damage",
	"tank",
	"robots",
	"healing",
	"survival",
	"support",
	"objective",
] as const;
export type RatingComponent = (typeof RATING_COMPONENTS)[number];

export const RATING_ROLES = ["fighter", "medic", "engineer"] as const;
export type RatingRole = (typeof RATING_ROLES)[number];

export interface RatingTuning {
	/** Weights in RATING_COMPONENTS order, per role. */
	fighter: readonly number[];
	medic: readonly number[];
	engineer: readonly number[];
	/** Runs a merc needs before a career rating shows. */
	minRuns: number;
	/** Most one component can count, as a multiple of the average. */
	cap: number;
	/** Runs a class and difficulty need before their own average is used. */
	baselineRuns: number;
}

export const RATING_DEFAULTS: RatingTuning = {
	baselineRuns: 20,
	cap: 3,
	// damage, tank, robots, healing, survival, support, objective
	engineer: [0.25, 0.1, 0.15, 0, 0.15, 0.25, 0.1],
	fighter: [0.35, 0.15, 0.15, 0, 0.15, 0.05, 0.15],
	medic: [0.05, 0, 0.05, 0.5, 0.15, 0.2, 0.05],
	minRuns: 3,
};

export function ratingRole(classId: string | null): RatingRole {
	if (classId === "medic") {
		return "medic";
	}
	return classId === "engineer" ? "engineer" : "fighter";
}

/** The numbers each component reads in one run; null when not reported. */
export function componentValues(
	run: CompetitiveRun
): Record<RatingComponent, number | null> {
	const minutes = run.seconds / 60;
	const waves = mercWaves(run).attempted;
	const perMinute = (value: number | null | undefined) =>
		typeof value === "number" && minutes >= 0.5 ? value / minutes : null;
	const perWave = (...values: (number | null | undefined)[]) =>
		values.every((value) => typeof value === "number") && waves > 0
			? values.reduce<number>((sum, value) => sum + (value ?? 0), 0) / waves
			: null;
	const { counts } = run;
	return {
		damage: perMinute(run.damage),
		healing: perMinute(run.healing),
		objective: perWave(counts.bombResets, counts.carrierKills ?? 0),
		robots: perMinute(run.robots),
		support: perWave(counts.assists, counts.revives, counts.buildingsBuilt),
		survival: perWave(counts.deaths),
		tank: perMinute(counts.tankDamage),
	};
}

export type ComponentMeans = Partial<
	Record<RatingComponent, { mean: number; runs: number }>
>;

/** The average merc: component means by class and difficulty, by class, and over everyone. */
export interface RatingBaselines {
	cells: Readonly<Record<string, ComponentMeans>>;
}

function cellKey(
	classId: string | null,
	difficulty: CompetitiveDifficulty | null
): string {
	return `${classId ?? "*"}|${difficulty ?? "*"}`;
}

/** Component means from every merc's runs (Blitz left out). */
export function ratingBaselines(
	runs: readonly CompetitiveRun[]
): RatingBaselines {
	const sums = new Map<
		string,
		Partial<Record<RatingComponent, [number, number]>>
	>();
	for (const run of comparable(runs)) {
		const values = componentValues(run);
		for (const key of [
			cellKey(run.classId, run.difficulty),
			cellKey(run.classId, null),
			cellKey(null, null),
		]) {
			const cell = sums.get(key) ?? {};
			for (const component of Object.keys(values) as RatingComponent[]) {
				const value = values[component];
				if (value !== null) {
					const sum = cell[component] ?? [0, 0];
					cell[component] = [sum[0] + value, sum[1] + 1];
				}
			}
			sums.set(key, cell);
		}
	}
	const cells: Record<string, ComponentMeans> = {};
	for (const [key, cell] of sums) {
		const means: ComponentMeans = {};
		for (const [component, [total, count]] of Object.entries(cell) as [
			RatingComponent,
			[number, number],
		][]) {
			means[component] = { mean: total / count, runs: count };
		}
		cells[key] = means;
	}
	return { cells };
}

/** The mean a run is held to: its class and difficulty, else its class, else everyone. */
export function baselineFor(
	baselines: RatingBaselines,
	run: Pick<CompetitiveRun, "classId" | "difficulty">,
	component: RatingComponent,
	tuning: RatingTuning = RATING_DEFAULTS
): number | null {
	for (const key of [
		cellKey(run.classId, run.difficulty),
		cellKey(run.classId, null),
		cellKey(null, null),
	]) {
		const entry = baselines.cells[key]?.[component];
		if (entry && entry.runs >= tuning.baselineRuns && entry.mean > 0) {
			return entry.mean;
		}
	}
	const any = baselines.cells[cellKey(null, null)]?.[component];
	return any && any.mean > 0 ? any.mean : null;
}

/** How a run's component compares with the mean: 1 is average, capped. */
export function componentScore(
	component: RatingComponent,
	value: number,
	mean: number,
	cap: number
): number {
	// Deaths: fewer is better, with a quarter death per wave of slack so a
	// deathless run is good, not endless.
	const score =
		component === "survival" ? (mean + 0.25) / (value + 0.25) : value / mean;
	return Math.max(0, Math.min(cap, score));
}

/**
 * One run's Renown Rating: the weighted mean of its component scores, with
 * the weights of its class's role. Components the run does not report, or
 * that have no average yet, drop out and the rest are weighted up. Null when
 * none is left. 1.00 is the average merc of the class on that difficulty.
 */
export function runRating(
	run: CompetitiveRun,
	baselines: RatingBaselines,
	tuning: RatingTuning = RATING_DEFAULTS
): number | null {
	if (run.playlist === "blitz") {
		return null;
	}
	const weights = tuning[ratingRole(run.classId)];
	const values = componentValues(run);
	let weighted = 0;
	let weight = 0;
	RATING_COMPONENTS.forEach((component, index) => {
		const w = weights[index] ?? 0;
		const value = values[component];
		const mean = baselineFor(baselines, run, component, tuning);
		if (w <= 0 || value === null || mean === null) {
			return;
		}
		weighted += w * componentScore(component, value, mean, tuning.cap);
		weight += w;
	});
	return weight > 0 ? round(weighted / weight, 2) : null;
}

/** The mean of a merc's run ratings; null below `minRuns` rated runs. */
export function careerRating(
	ratings: readonly (number | null)[],
	tuning: RatingTuning = RATING_DEFAULTS
): number | null {
	const rated = ratings.filter((rating): rating is number => rating !== null);
	if (rated.length < Math.max(1, tuning.minRuns)) {
		return null;
	}
	return round(
		rated.reduce((sum, rating) => sum + rating, 0) / rated.length,
		2
	);
}

/* WAST and wave MVPs (need a per wave log in the run report) ----------- */

/** One merc's wave, from the run report's per wave log. */
export interface WaveLogEntry {
	wave: number;
	/** How long the wave took, for the per minute parts of its rating. */
	seconds: number;
	kills: number;
	assists: number;
	deaths: number;
	damage: number;
	tankDamage: number;
	healing: number;
	robots: number;
	/** Revives, buildings rebuilt and ubers: the "traded" of WAST. */
	support: number;
}

/**
 * WAST: the share of waves where the merc got a Kill, an Assist, Survived
 * (no death), or Traded (supported: healed, revived or rebuilt). Null with
 * no logged wave.
 */
export function wastOf(log: readonly WaveLogEntry[]): number | null {
	const good = log.filter(
		(wave) =>
			wave.kills > 0 ||
			wave.assists > 0 ||
			wave.deaths === 0 ||
			wave.support > 0 ||
			wave.healing > 0
	).length;
	return ratio(good, log.length);
}

/** A merc's wave rating: the run rating of that one wave, against the same averages. */
export function waveRating(
	entry: WaveLogEntry,
	merc: { classId: string | null; difficulty: CompetitiveDifficulty },
	baselines: RatingBaselines,
	tuning: RatingTuning = RATING_DEFAULTS
): number | null {
	const wave: CompetitiveRun = {
		at: "",
		classId: merc.classId,
		completed: true,
		counts: {
			assists: entry.assists,
			buildingsBuilt: 0,
			deaths: entry.deaths,
			revives: entry.support,
			tankDamage: entry.tankDamage,
		},
		damage: entry.damage,
		difficulty: merc.difficulty,
		displayName: "",
		healing: entry.healing,
		key: "",
		map: "",
		missionId: "",
		playlist: "missions",
		robots: entry.robots,
		seconds: Math.max(30, entry.seconds),
		squad: 1,
		squadCompleted: true,
		steamId: "",
		wave: entry.wave,
		wavesCleared: 1,
	};
	return runRating(wave, baselines, tuning);
}

/**
 * Each wave's MVP in one run: the merc with the best wave rating. Ties go
 * to more damage, then the lower Steam id.
 */
export function waveMvps(
	squad: readonly {
		steamId: string;
		classId: string | null;
		difficulty: CompetitiveDifficulty;
		log: readonly WaveLogEntry[];
	}[],
	baselines: RatingBaselines,
	tuning: RatingTuning = RATING_DEFAULTS
): Map<number, string> {
	const waves = new Set(
		squad.flatMap((merc) => merc.log.map((entry) => entry.wave))
	);
	const mvps = new Map<number, string>();
	for (const wave of waves) {
		let best: { damage: number; score: number; steamId: string } | null = null;
		for (const merc of squad) {
			const entry = merc.log.find((logged) => logged.wave === wave);
			const score = entry ? waveRating(entry, merc, baselines, tuning) : null;
			if (!entry || score === null) {
				continue;
			}
			if (
				best === null ||
				score > best.score ||
				(score === best.score &&
					(entry.damage > best.damage ||
						(entry.damage === best.damage && merc.steamId < best.steamId)))
			) {
				best = { damage: entry.damage, score, steamId: merc.steamId };
			}
		}
		if (best) {
			mvps.set(wave, best.steamId);
		}
	}
	return mvps;
}

/* Percentiles ------------------------------------------------------------ */

export const PERCENTILE_TIERS = [1, 5, 10, 25, 50] as const;

export interface Percentile {
	/** The top share the merc is in, 1 to 100 (1 is the top 1%). */
	top: number;
	/** "Top 1%", "Top 5%", ... or null below the top half. */
	tier: string | null;
	/** Mercs compared. */
	of: number;
}

/**
 * Where a value stands among everyone's: its rank (1 + the mercs who are
 * better) over the number of mercs, as a top share rounded up.
 */
export function percentileOf(
	value: number,
	population: readonly number[],
	lowerIsBetter = false
): Percentile | null {
	if (population.length === 0) {
		return null;
	}
	const better = population.filter((other) =>
		lowerIsBetter ? other < value : other > value
	).length;
	const top = Math.min(
		100,
		Math.max(1, Math.ceil(((better + 1) / population.length) * 100))
	);
	const tier = PERCENTILE_TIERS.find((cut) => top <= cut);
	return {
		of: population.length,
		tier: tier === undefined ? null : `Top ${tier}%`,
		top,
	};
}
