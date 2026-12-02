// Timed missions: the run timer, records and leaderboards, kept the way surf,
// bhop and jump servers keep them. A run is timed from the moment its first
// wave starts to the moment its last wave is cleared, to the millisecond,
// with a split at every wave cleared. Records are kept all time and per
// season, for every mission, track and squad size.
//
// This file stands on its own, so the portal, the API and the tests can each
// use it without the rest of the game data. The game server plugin follows
// the same rules; keep `renown/timer.inc` in step with the numbers here.

/**
 * The routes a mission can be timed on. Each is its own board, the way a
 * surf map has a main track and bonus tracks.
 * - `mission`: the whole mission from wave 1 (the Missions playlist).
 * - `blitz`: the Blitz route, which starts at a late wave.
 * - `elite`: the whole mission under Elite Ops modifiers.
 * Expeditions have no end, so they keep their best-wave board instead.
 */
export const TIMER_TRACKS = ["mission", "blitz", "elite"] as const;
export type TimerTrack = (typeof TIMER_TRACKS)[number];

export const TIMER_TRACK_LABELS: Readonly<Record<TimerTrack, string>> = {
	blitz: "Blitz",
	elite: "Elite Ops",
	mission: "Full mission",
};

/** The track a run is timed on, from the playlist it was played on. */
export function timerTrackForPlaylist(
	playlistId: string | null | undefined
): TimerTrack | null {
	switch (playlistId) {
		case "missions":
		case null:
		case undefined:
			return "mission";
		case "blitz":
			return "blitz";
		case "elite":
			return "elite";
		default:
			return null;
	}
}

export function isTimerTrack(value: unknown): value is TimerTrack {
	return (
		typeof value === "string" &&
		(TIMER_TRACKS as readonly string[]).includes(value)
	);
}

/**
 * Squad size classes. Every run counts on `any`, and also on the class of
 * its squad size, like the styles of a timer server.
 */
export const TIMER_CATEGORIES = [
	"any",
	"solo",
	"duo",
	"small",
	"full",
] as const;
export type TimerCategory = (typeof TIMER_CATEGORIES)[number];

export const TIMER_CATEGORY_LABELS: Readonly<Record<TimerCategory, string>> = {
	any: "Any squad",
	duo: "Duo",
	full: "5+ mercs",
	small: "3-4 mercs",
	solo: "Solo",
};

export function isTimerCategory(value: unknown): value is TimerCategory {
	return (
		typeof value === "string" &&
		(TIMER_CATEGORIES as readonly string[]).includes(value)
	);
}

/** The squad size class of a run with this many mercs who finished it. */
export function timerSizeCategory(
	squadSize: number
): Exclude<TimerCategory, "any"> {
	if (squadSize <= 1) {
		return "solo";
	}
	if (squadSize === 2) {
		return "duo";
	}
	if (squadSize <= 4) {
		return "small";
	}
	return "full";
}

/** Every board a run counts on: `any` first, then its size class. */
export function timerCategoriesForSquad(
	squadSize: number
): readonly TimerCategory[] {
	return ["any", timerSizeCategory(squadSize)];
}

/** "all" is the all-time board; a season id is that season's board. */
export const TIMER_ALL_TIME = "all";

// Limits a run must keep to be believable. A game server that reports a run
// outside them is refused, the way timer servers refuse a zone skip.

/** Mercs a run can list. A TF2 server holds at most this many players. */
export const TIMER_MAX_SQUAD = 10;
/** No wave of a real mission is cleared faster than this. */
export const TIMER_MIN_WAVE_MS = 15_000;
/** A run longer than this is not a speed run; it stays off the boards. */
export const TIMER_MAX_RUN_MS = 4 * 60 * 60 * 1000;
/** Most waves a route can have (Expeditions are not timed). */
export const TIMER_MAX_WAVES = 64;

export interface TimedRunMerc {
	/** The merc's class at the end of the run, for example "medic". */
	className: string | null;
	displayName: string;
	/**
	 * True when the merc was in the run when its first wave started and is
	 * still in at the end. Only they get the time as a personal best, the
	 * way a timer server stops your timer when you join mid-run.
	 */
	fromStart: boolean;
	steamId: string;
}

/** What a game server reports when a timed run ends with a clear. */
export interface TimedRunSubmission {
	/** Total time from the first wave start to the last wave cleared. */
	durationMs: number;
	/** ISO time the last wave was cleared. */
	finishedAt: string;
	mapId: string;
	/** The population file, as `findMissionWaves` reads it. */
	missionId: string;
	runId: string;
	serverId: string;
	/**
	 * Time since the first wave started at the moment each wave was cleared,
	 * one per wave of the route, in order. The last one is the run time.
	 */
	splitsMs: readonly number[];
	/** Mercs in the server when the last wave was cleared. */
	squad: readonly TimedRunMerc[];
	/** The wave the route starts at: 1, or later on Blitz. */
	startWave: number;
	track: TimerTrack;
}

/**
 * Why a submitted run cannot go on the boards, or null when it can.
 * `routeWaves` is the number of waves the route has, when the catalog knows
 * the mission.
 */
export function timedRunProblem(
	run: TimedRunSubmission,
	routeWaves?: number
): string | null {
	if (!Number.isInteger(run.durationMs) || run.durationMs <= 0) {
		return "Run time must be a whole number of milliseconds";
	}
	if (run.durationMs > TIMER_MAX_RUN_MS) {
		return "Run is too long to be timed";
	}
	if (run.splitsMs.length === 0 || run.splitsMs.length > TIMER_MAX_WAVES) {
		return "Run needs one split per wave";
	}
	if (routeWaves !== undefined && run.splitsMs.length !== routeWaves) {
		return "Run splits do not match the mission's waves";
	}
	let previous = 0;
	for (const split of run.splitsMs) {
		if (!Number.isInteger(split) || split - previous < TIMER_MIN_WAVE_MS) {
			return "A wave was cleared faster than a wave can be";
		}
		previous = split;
	}
	if (previous !== run.durationMs) {
		return "The last split must be the run time";
	}
	if (run.squad.length === 0 || run.squad.length > TIMER_MAX_SQUAD) {
		return "Run needs between 1 and 10 mercs";
	}
	const ids = new Set(run.squad.map((merc) => merc.steamId));
	if (ids.size !== run.squad.length) {
		return "A merc is listed twice";
	}
	if (!run.squad.some((merc) => merc.fromStart)) {
		return "Nobody played the run from the start";
	}
	return null;
}

/** Mercs whose time counts: in from the first wave and in at the end. */
export function timedRunFinishers(
	run: Pick<TimedRunSubmission, "squad">
): readonly TimedRunMerc[] {
	return run.squad.filter((merc) => merc.fromStart);
}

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
	splitsMs: readonly number[]
): number[] {
	const segments = waveSegments(splitsMs);
	return segments.map((segment, index) => {
		const earlier = best?.[index];
		return typeof earlier === "number" && earlier < segment ? earlier : segment;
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

// What the API answers. Times are milliseconds; dates are ISO strings.

export interface TimerSquadMember {
	displayName: string;
	/** False for a merc who joined after the first wave. */
	fromStart: boolean;
	steamId: string;
}

/** One run on a board. A run shows once, at its place. */
export interface TimerBoardRow {
	finishedAt: string;
	/** Behind the top time; 0 for the top row. */
	gapMs: number;
	place: number;
	points: number;
	runId: string;
	splitsMs: readonly number[];
	squad: readonly TimerSquadMember[];
	timeMs: number;
}

export interface TimerBoard {
	category: TimerCategory;
	/** Mercs with a time on this board. */
	finishers: number;
	missionId: string;
	/** "all" or a season id. */
	period: string;
	rows: readonly TimerBoardRow[];
	/** Runs on this board (each run once), for paging. */
	total: number;
	track: TimerTrack;
	/** The signed-in merc's own best run here, wherever it places. */
	you: TimerBoardRow | null;
}

/** A timed board on the records index, with its top times. */
export interface TimerMissionSummary {
	finishers: number;
	mapId: string;
	missionId: string;
	/** The all-time top run. */
	record: TimerBoardRow | null;
	/** The top run of the current season. */
	seasonRecord: TimerBoardRow | null;
	title: string;
	track: TimerTrack;
	waves: number;
	/** The signed-in merc's personal best and place, all time. */
	you: { place: number; timeMs: number } | null;
}

export interface TimerIndex {
	missions: readonly TimerMissionSummary[];
	seasonId: string;
}

export type TimerFeedKind = "record" | "season-record" | "first-clear";

/** A new record, for the feed of recent records. */
export interface TimerFeedEntry {
	category: TimerCategory;
	finishedAt: string;
	/** Faster than the time it replaced; null when the board was empty. */
	gainMs: number | null;
	kind: TimerFeedKind;
	missionId: string;
	runId: string;
	squad: readonly TimerSquadMember[];
	timeMs: number;
	title: string;
	track: TimerTrack;
}

/** One of a merc's personal bests. */
export interface TimerPersonalBest {
	bestSegmentsMs: readonly number[];
	category: TimerCategory;
	finishedAt: string;
	finishers: number;
	missionId: string;
	place: number;
	points: number;
	runId: string;
	/** The merc's best this season on the same board, or null. */
	seasonBestMs: number | null;
	splitsMs: readonly number[];
	timeMs: number;
	title: string;
	track: TimerTrack;
}

export interface TimerRankingRow {
	displayName: string;
	place: number;
	points: number;
	/** Personal bests that are also the board's top time. */
	records: number;
	/** Boards with a personal best. */
	runs: number;
	steamId: string;
	tierId: string;
}

export interface TimerRanking {
	/** "all" or a season id. */
	period: string;
	/** Mercs with any points. */
	ranked: number;
	rows: readonly TimerRankingRow[];
	you: TimerRankingRow | null;
}

export interface TimerPlayer {
	displayName: string;
	personalBests: readonly TimerPersonalBest[];
	ranking: TimerRankingRow | null;
	seasonRanking: TimerRankingRow | null;
	steamId: string;
}

/** One run with its splits, next to the records it chased. */
export interface TimerRunDetail {
	category: TimerCategory;
	finishedAt: string;
	mapId: string;
	missionId: string;
	place: number | null;
	/** The board's top run, for split comparison. */
	record: TimerBoardRow | null;
	runId: string;
	seasonId: string;
	splitsMs: readonly number[];
	squad: readonly TimerSquadMember[];
	startWave: number;
	timeMs: number;
	title: string;
	track: TimerTrack;
}

/** What the game server needs at the start of a run to show live splits. */
export interface TimerCompare {
	category: "any";
	/** Each merc's personal best splits on this board. */
	mercs: readonly {
		place: number | null;
		personalBestMs: number | null;
		personalBestSplitsMs: readonly number[];
		seasonBestMs: number | null;
		steamId: string;
	}[];
	missionId: string;
	record: {
		displayName: string;
		splitsMs: readonly number[];
		timeMs: number;
	} | null;
	seasonRecord: {
		displayName: string;
		splitsMs: readonly number[];
		timeMs: number;
	} | null;
	track: TimerTrack;
}

/** One merc's result on one board, answered to the game server. */
export interface TimerOutcome extends TimerJudgement {
	category: TimerCategory;
	finishers: number;
	/** "all" or the season id. */
	period: string;
	/** The merc's place on the board after this run. */
	place: number;
	steamId: string;
}

export interface TimerSubmitAnswer {
	accepted: boolean;
	/** For mercs in from the start only, on every board the run counts on. */
	outcomes: readonly TimerOutcome[];
	runId: string;
}
