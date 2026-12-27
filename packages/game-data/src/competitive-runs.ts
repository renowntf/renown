// Competitive stats, part 1: the runs they are read from, and what the runs
// alone tell (wave win ratio, wave times, the hardest wave, first try clears,
// form and streaks, splits). Ratings, rates and percentiles are in
// competitive-rating.ts, the answer shapes in competitive-answers.ts. The
// formulas are listed on the docs page "Competitive stats".
//
// A stored run (renown_run_sessions) is one row per merc and run. Its runId
// stays the same when the squad loses a wave and retries it, so a run is one
// mission attempt, retries included. Blitz starts at a late wave: it stays
// out of every ratio and time here and only shows as its own playlist line.
// Keep this file the same in both worktrees.

import { MVM_MISSIONS } from "./mvm-missions";

export const COMPETITIVE_DIFFICULTIES = [
	"normal",
	"intermediate",
	"advanced",
	"expert",
	"nightmare",
	"other",
] as const;
export type CompetitiveDifficulty = (typeof COMPETITIVE_DIFFICULTIES)[number];

export const COMPETITIVE_PLAYLISTS = [
	"missions",
	"expeditions",
	"elite",
	"blitz",
	"raid",
	"escort",
	"invasion",
	"gauntlet",
	"civilian",
	"fort",
] as const;
export type CompetitivePlaylist = (typeof COMPETITIVE_PLAYLISTS)[number];

/** Squad size at the end of a run: 1 merc, 2 or 3, 4 or more. */
export const SQUAD_SIZES = ["solo", "small", "full"] as const;
export type SquadSize = (typeof SQUAD_SIZES)[number];

/**
 * Counts a merc's run adds up to, when known. Read from the run report when
 * the plugin sends them, else from the change in the merc's career stats
 * since their last run on the same server (careerDelta). `carrierKills` and
 * `wavesLost` are not in the career stats: they wait for the run report.
 */
export const RUN_COUNTS = [
	"kills",
	"deaths",
	"assists",
	"tankDamage",
	"damageTaken",
	"credits",
	"revives",
	"buildingsBuilt",
	"bombResets",
	"carrierKills",
	"wavesLost",
] as const;
export type RunCount = (typeof RUN_COUNTS)[number];
export type RunCounts = Partial<Record<RunCount, number>>;

/** Career stat key (plugin sync `stats`) for each count it can give. */
export const CAREER_KEYS_OF_COUNTS: Readonly<
	Partial<Record<RunCount, string>>
> = {
	assists: "assists",
	bombResets: "bombResets",
	buildingsBuilt: "buildingsBuilt",
	credits: "creditsCollected",
	damageTaken: "damageTaken",
	deaths: "deaths",
	kills: "kills",
	revives: "revives",
	tankDamage: "bossDamage",
};

/** One merc's part in one run, as the competitive stats read it. */
export interface CompetitiveRun {
	/** serverId:runId, the same for every merc of the run. */
	key: string;
	steamId: string;
	displayName: string;
	classId: string | null;
	map: string;
	missionId: string;
	playlist: CompetitivePlaylist;
	difficulty: CompetitiveDifficulty;
	/** Mercs who reported the run. */
	squad: number;
	/** The merc's own result (there for every wave of the route). */
	completed: boolean;
	/** The squad's result. */
	squadCompleted: boolean;
	/** The wave the run reached. */
	wave: number;
	/** Waves the merc cleared in the run. */
	wavesCleared: number;
	seconds: number;
	damage: number | null;
	healing: number | null;
	robots: number | null;
	counts: RunCounts;
	/** ISO time of the run's last report. */
	at: string;
}

/** One run with every merc folded in, for mission and map pages. */
export interface SquadRun {
	key: string;
	map: string;
	missionId: string;
	playlist: CompetitivePlaylist;
	completed: boolean;
	/** The first wave any merc of the run played (1 unless they joined late). */
	firstWave: number;
	wave: number;
	seconds: number;
	/** Waves the squad lost, null when no merc's report says. */
	wavesLost: number | null;
}

const DIFFICULTY_OF_MISSION: ReadonlyMap<string, CompetitiveDifficulty> =
	new Map(
		MVM_MISSIONS.map((mission) => [
			mission.popfile.toLowerCase().replaceAll(/[^a-z0-9_-]/g, "-"),
			mission.difficulty,
		])
	);

/** The difficulty of a run's mission; "other" outside Valve's missions. */
export function missionDifficulty(missionId: string): CompetitiveDifficulty {
	const id = missionId.toLowerCase();
	return (
		DIFFICULTY_OF_MISSION.get(id) ??
		DIFFICULTY_OF_MISSION.get(id.replace(/-pop$/, "")) ??
		"other"
	);
}

/** The playlist of a run; an older report without one goes by its mode. */
export function playlistOf(
	playlistId: string | null | undefined,
	mode: string | null | undefined
): CompetitivePlaylist {
	const known = COMPETITIVE_PLAYLISTS.find((entry) => entry === playlistId);
	if (known) {
		return known;
	}
	return mode === "expedition" ? "expeditions" : "missions";
}

export function squadSizeOf(mercs: number): SquadSize {
	if (mercs <= 1) {
		return "solo";
	}
	return mercs <= 3 ? "small" : "full";
}

function whole(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
		? Math.floor(value)
		: null;
}

/**
 * A run's counts from the merc's career stats at the end of this run and at
 * the end of their last run on the same server. Null when there is no
 * earlier run, a total went down (stats reset), or more waves were cleared
 * in between than in this run (a run on another server came between).
 */
export function careerDelta(
	previous: Readonly<Record<string, unknown>> | null | undefined,
	current: Readonly<Record<string, unknown>> | null | undefined,
	wavesThisRun: number
): RunCounts | null {
	if (!(previous && current)) {
		return null;
	}
	const waves =
		(whole(current.wavesCleared) ?? 0) - (whole(previous.wavesCleared) ?? 0);
	if (waves < 0 || waves > wavesThisRun + 1) {
		return null;
	}
	const counts: RunCounts = {};
	for (const count of RUN_COUNTS) {
		const key = CAREER_KEYS_OF_COUNTS[count];
		if (!key) {
			continue;
		}
		const before = whole(previous[key]);
		const after = whole(current[key]);
		if (before === null || after === null) {
			continue;
		}
		if (after < before) {
			return null;
		}
		counts[count] = after - before;
	}
	return counts;
}

/** Waves a merc played in a run and how many of them they cleared. */
export function mercWaves(run: CompetitiveRun): {
	attempted: number;
	cleared: number;
} {
	const cleared = Math.max(0, run.wavesCleared);
	const lost =
		run.counts.wavesLost ?? (run.completed || run.squadCompleted ? 0 : 1);
	return { attempted: cleared + Math.max(0, lost), cleared };
}

/** The runs that count for ratios and times: every one but Blitz. */
export function comparable<T extends { playlist: CompetitivePlaylist }>(
	runs: readonly T[]
): T[] {
	return runs.filter((run) => run.playlist !== "blitz");
}

/** clears / attempts to three places; null with no attempts. */
export function ratio(part: number, whole: number): number | null {
	return whole > 0
		? Math.round((Math.min(part, whole) / whole) * 1000) / 1000
		: null;
}

/* Waves of one mission ------------------------------------------------- */

export interface WaveLine {
	wave: number;
	/** Runs that played the wave. */
	reached: number;
	/** Runs that got past it. */
	cleared: number;
	/** cleared / reached; null when no run reached it. */
	winRatio: number | null;
	/** Mean and best time the wave took in timed clears, whole seconds. */
	averageSeconds: number | null;
	bestSeconds: number | null;
	timedRuns: number;
}

/**
 * Each wave of a mission: the runs that reached it and the runs that got
 * past it. A run counts once per wave, so a wave lost and won again on a
 * retry in the same run counts as cleared (until runs report lost waves).
 */
export function waveLines(
	runs: readonly SquadRun[],
	waves?: number
): WaveLine[] {
	const counted = comparable(runs);
	const last = Math.max(waves ?? 0, ...counted.map((run) => run.wave), 0);
	const lines: WaveLine[] = [];
	for (let wave = 1; wave <= Math.min(last, 128); wave++) {
		let reached = 0;
		let cleared = 0;
		for (const run of counted) {
			if (wave < run.firstWave || wave > run.wave) {
				continue;
			}
			reached += 1;
			if (wave < run.wave || run.completed) {
				cleared += 1;
			}
		}
		lines.push({
			averageSeconds: null,
			bestSeconds: null,
			cleared,
			reached,
			timedRuns: 0,
			wave,
			winRatio: ratio(cleared, reached),
		});
	}
	return lines;
}

/** A timed clear: where the route started and the time at each wave cleared. */
export interface TimedSplits {
	startWave: number;
	splitsMs: readonly number[];
}

/** Adds each wave's mean and best time from timed clears to the lines. */
export function withWaveTimes(
	lines: readonly WaveLine[],
	timed: readonly TimedSplits[]
): WaveLine[] {
	const times = new Map<number, number[]>();
	for (const run of timed) {
		let previous = 0;
		run.splitsMs.forEach((split, index) => {
			const segment = split - previous;
			previous = split;
			if (!(Number.isFinite(segment) && segment > 0)) {
				return;
			}
			const wave = Math.max(1, Math.floor(run.startWave)) + index;
			times.set(wave, [...(times.get(wave) ?? []), segment]);
		});
	}
	const byWave = new Map(lines.map((line) => [line.wave, line]));
	for (const wave of times.keys()) {
		if (!byWave.has(wave)) {
			byWave.set(wave, {
				averageSeconds: null,
				bestSeconds: null,
				cleared: 0,
				reached: 0,
				timedRuns: 0,
				wave,
				winRatio: null,
			});
		}
	}
	return [...byWave.values()]
		.sort((a, b) => a.wave - b.wave)
		.map((line) => {
			const segments = times.get(line.wave) ?? [];
			if (segments.length === 0) {
				return line;
			}
			const sum = segments.reduce((total, segment) => total + segment, 0);
			return {
				...line,
				averageSeconds: Math.round(sum / segments.length / 1000),
				bestSeconds: Math.round(Math.min(...segments) / 1000),
				timedRuns: segments.length,
			};
		});
}

/** Fewest runs a wave needs before it can be called the hardest. */
export const HARDEST_WAVE_MIN_RUNS = 5;

/** The wave with the lowest win ratio (the later one on a tie); null with too few runs. */
export function hardestWave(
	lines: readonly WaveLine[],
	minRuns = HARDEST_WAVE_MIN_RUNS
): WaveLine | null {
	let hardest: WaveLine | null = null;
	for (const line of lines) {
		if (line.winRatio === null || line.reached < minRuns) {
			continue;
		}
		if (hardest === null || line.winRatio <= (hardest.winRatio ?? 1)) {
			hardest = line;
		}
	}
	return hardest;
}

export interface FirstTry {
	/** Runs whose lost waves are known. */
	runs: number;
	/** Of them, cleared with no lost wave. */
	firstTry: number;
	/** firstTry / runs; null until runs report lost waves. */
	rate: number | null;
}

/** Runs cleared with no lost wave, of the runs that say how many they lost. */
export function firstTryClears(
	runs: readonly {
		completed: boolean;
		playlist: CompetitivePlaylist;
		wavesLost: number | null;
	}[]
): FirstTry {
	const known = comparable(runs).filter((run) => run.wavesLost !== null);
	const firstTry = known.filter(
		(run) => run.completed && run.wavesLost === 0
	).length;
	return { firstTry, rate: ratio(firstTry, known.length), runs: known.length };
}

/* Form and streaks ------------------------------------------------------ */

export const FORM_RUNS = 10;

export interface FormDot {
	at: string;
	cleared: boolean;
	map: string;
	missionId: string;
	rating: number | null;
}

export interface Form {
	/** Newest first, at most FORM_RUNS. */
	last: FormDot[];
	/** Clears in a row up to the newest run. */
	currentStreak: number;
	bestStreak: number;
}

/** Form from a merc's runs (any order); a run's rating when given. */
export function formOf(
	runs: readonly CompetitiveRun[],
	ratingOf: (run: CompetitiveRun) => number | null = () => null
): Form {
	const newest = comparable(runs)
		.slice()
		.sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key));
	let currentStreak = 0;
	while (currentStreak < newest.length && newest[currentStreak]?.completed) {
		currentStreak += 1;
	}
	let bestStreak = 0;
	let streak = 0;
	for (const run of newest) {
		streak = run.completed ? streak + 1 : 0;
		bestStreak = Math.max(bestStreak, streak);
	}
	return {
		bestStreak,
		currentStreak,
		last: newest.slice(0, FORM_RUNS).map((run) => ({
			at: run.at,
			cleared: run.completed,
			map: run.map,
			missionId: run.missionId,
			rating: ratingOf(run),
		})),
	};
}

/* Splits ---------------------------------------------------------------- */

export const SPLIT_KINDS = [
	"class",
	"map",
	"difficulty",
	"squad",
	"playlist",
] as const;
export type SplitKind = (typeof SPLIT_KINDS)[number];

export function splitKey(run: CompetitiveRun, kind: SplitKind): string {
	switch (kind) {
		case "class":
			return run.classId ?? "unknown";
		case "map":
			return run.map;
		case "difficulty":
			return run.difficulty;
		case "squad":
			return squadSizeOf(run.squad);
		case "playlist":
			return run.playlist;
	}
}

/** Most lines one split answers. */
export const SPLIT_LINE_LIMIT = 30;

/**
 * The merc's runs grouped by one split, most runs first. Blitz runs stay
 * out of every split but the playlist one, where they are their own line.
 */
export function groupRuns(
	runs: readonly CompetitiveRun[],
	kind: SplitKind
): Map<string, CompetitiveRun[]> {
	const groups = new Map<string, CompetitiveRun[]>();
	for (const run of kind === "playlist" ? runs : comparable(runs)) {
		const key = splitKey(run, kind);
		groups.set(key, [...(groups.get(key) ?? []), run]);
	}
	return new Map(
		[...groups.entries()]
			.sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
			.slice(0, SPLIT_LINE_LIMIT)
	);
}
