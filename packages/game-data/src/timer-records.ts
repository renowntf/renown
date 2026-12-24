// Timed missions: formatting, wave splits, records, points and rank titles.
// Part of the timer rules in timer.ts, which re-exports this file.

// Formatting. Times read like a timer server: 21:34.567, 1:02:03.004.

function pad(value: number, width: number): string {
	return String(value).padStart(width, "0");
}

/** A run time: `m:ss.mmm`, or `h:mm:ss.mmm` from an hour on. */
export function formatRunTime(ms: number): string {
	const total = Math.max(0, Math.round(ms));
	const millis = total % 1000;
	const seconds = Math.floor(total / 1000) % 60;
	const minutes = Math.floor(total / 60_000) % 60;
	const hours = Math.floor(total / 3_600_000);
	const tail = `${pad(seconds, 2)}.${pad(millis, 3)}`;
	return hours > 0
		? `${hours}:${pad(minutes, 2)}:${tail}`
		: `${minutes}:${tail}`;
}

/** A difference: `-0:01.234` is faster, `+0:01.234` slower, `±0:00.000` even. */
export function formatTimeDelta(ms: number): string {
	const rounded = Math.round(ms);
	if (rounded === 0) {
		return "±0:00.000";
	}
	return `${rounded < 0 ? "-" : "+"}${formatRunTime(Math.abs(rounded))}`;
}

/** "1 lost try", "3 lost tries", or null for a run that lost no wave. */
export function lostTriesLabel(lostTries: number | undefined): string | null {
	if (!lostTries) {
		return null;
	}
	return `${lostTries} lost ${lostTries === 1 ? "try" : "tries"}`;
}

/** The time each wave took on its own, from the cumulative splits. */
export function waveSegments(splitsMs: readonly number[]): number[] {
	return splitsMs.map((split, index) => split - (splitsMs[index - 1] ?? 0));
}

/**
 * Each split against a reference run's split at the same wave: negative is
 * ahead. Null where the reference has no split for that wave.
 */
export function splitDeltas(
	splitsMs: readonly number[],
	referenceMs: readonly number[] | null | undefined
): (number | null)[] {
	return splitsMs.map((split, index) => {
		const reference = referenceMs?.[index];
		return typeof reference === "number" ? split - reference : null;
	});
}

/**
 * The best time each wave was ever cleared in, across a merc's runs on one
 * board. Pass the earlier best segments (or null) and a new run's splits.
 */
export function mergeBestSegments(
	best: readonly number[] | null | undefined,
	splitsMs: readonly number[],
	skipped: readonly number[] = []
): number[] {
	const segments = waveSegments(splitsMs);
	return segments.map((segment, index) => {
		const earlier = best?.[index];
		return typeof earlier === "number" &&
			(earlier < segment || skipped.includes(index))
			? earlier
			: segment;
	});
}

/** Sum of best: the run time if every wave went as well as its best. */
export function sumOfBest(bestSegmentsMs: readonly number[]): number {
	return bestSegmentsMs.reduce((total, segment) => total + segment, 0);
}

// Records. A tie never beats a time: the older run keeps the record.

export interface TimerStanding {
	/** The merc's best time on the board before this run, or null. */
	personalBestMs: number | null;
	/** The board's best time before this run, or null when it was empty. */
	recordMs: number | null;
}

export interface TimerJudgement {
	/** First time the merc finished this board. */
	firstClear: boolean;
	improvedPersonalBest: boolean;
	/** How much faster than the old personal best, when it improved. */
	personalBestGainMs: number | null;
	/** Beat the board's best (or the board was empty). */
	record: boolean;
	/** How much faster than the old record, when there was one. */
	recordGainMs: number | null;
}

/** What a run time means on one board for one merc. */
export function judgeTimedRun(
	timeMs: number,
	standing: TimerStanding
): TimerJudgement {
	const firstClear = standing.personalBestMs === null;
	const improvedPersonalBest =
		firstClear || timeMs < (standing.personalBestMs ?? 0);
	const record = standing.recordMs === null || timeMs < standing.recordMs;
	return {
		firstClear,
		improvedPersonalBest,
		personalBestGainMs:
			!firstClear && improvedPersonalBest && standing.personalBestMs !== null
				? standing.personalBestMs - timeMs
				: null,
		record,
		recordGainMs:
			record && standing.recordMs !== null ? standing.recordMs - timeMs : null,
	};
}

/**
 * Board order: the faster time first, and on a tie the run that was
 * finished first.
 */
export function compareTimedRuns(
	a: { finishedAt: string; timeMs: number },
	b: { finishedAt: string; timeMs: number }
): number {
	return a.timeMs - b.timeMs || a.finishedAt.localeCompare(b.finishedAt);
}

// Points and ranks. Every personal best on a board earns points from its
// place on that board; a merc's points are the sum over all boards of the
// `any` category. The ranking of all mercs by points gives the rank title.

/** Extra points for the top ten places of a board. */
export const TIMER_TOP_TEN_POINTS = [
	200, 150, 120, 100, 85, 70, 60, 50, 45, 40,
] as const;

/**
 * Points one personal best is worth: a share for finishing (10 per wave),
 * up to 100 more for beating the rest of the board, and the top ten bonus.
 */
export function timerPoints(
	place: number,
	finishers: number,
	waves: number
): number {
	if (place < 1 || finishers < 1 || place > finishers) {
		return 0;
	}
	const completion = 10 * Math.max(1, waves);
	const beaten = finishers > 1 ? (finishers - place) / (finishers - 1) : 1;
	const topTen = TIMER_TOP_TEN_POINTS[place - 1] ?? 0;
	return Math.round(completion + 100 * beaten + topTen);
}

export interface TimerTier {
	color: string;
	id: string;
	label: string;
	/**
	 * The share of ranked mercs at or above this tier, from the top. The
	 * first tier is the single top merc.
	 */
	topShare: number;
}

/**
 * Rank titles, named after TF2 item qualities and drawn in their colours.
 * Collector's is the one top merc of the season.
 */
export const TIMER_TIERS: readonly TimerTier[] = [
	{ color: "#AA0000", id: "collectors", label: "Collector's", topShare: 0 },
	{ color: "#8650AC", id: "unusual", label: "Unusual", topShare: 0.01 },
	{ color: "#CF6A32", id: "strange", label: "Strange", topShare: 0.05 },
	{ color: "#4D7455", id: "genuine", label: "Genuine", topShare: 0.15 },
	{ color: "#476291", id: "vintage", label: "Vintage", topShare: 0.35 },
	{ color: "#FFD700", id: "unique", label: "Unique", topShare: 0.7 },
	{ color: "#B2B2B2", id: "normal", label: "Normal", topShare: 1 },
];

/** The rank title of the merc in `place` out of `ranked` mercs. */
export function timerTierForPlace(place: number, ranked: number): TimerTier {
	const fallback = TIMER_TIERS.at(-1) as TimerTier;
	if (place < 1 || ranked < 1) {
		return fallback;
	}
	if (place === 1) {
		return TIMER_TIERS[0] as TimerTier;
	}
	for (const tier of TIMER_TIERS.slice(1)) {
		if (place <= Math.max(1, Math.ceil(tier.topShare * ranked))) {
			return tier;
		}
	}
	return fallback;
}
