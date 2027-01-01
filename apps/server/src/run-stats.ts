import {
	COMPETITIVE_LINE_LIMIT,
	type CompetitiveLine,
	type CompetitiveScope,
	type CompetitiveStats,
	emptyRunTotals,
	MAP_TOTALS_LIMIT,
	type MapTotals,
	type MapTotalsBoard,
	type MapTotalsSheet,
	type MissionTotals,
	type RunTotals,
	winRatio,
} from "@renown/game-data";

import { whole } from "./lib/stored-values";
import { RUN_OF_ROW, WAVE_OF_ROW } from "./run-of-row";

// Run stats (game-data run-stats.ts) as MongoDB aggregations over
// `renown_run_sessions`, which holds one row per merc and run. Every pipeline
// first folds the merc rows of a run into one run, so a run of six mercs
// counts once. Pure: the pipelines are plain data and the shaping is plain
// functions, so they are tested without a database (run-stats.test.ts). The
// routes are in routes/run-stats.ts.

export const RUN_SESSIONS = "renown_run_sessions";

/** Most merc rows one answer reads, newest first. */
export const RUN_ROW_LIMIT = 200_000;
/** Most maps or missions one merc count is kept for. */
const MERC_COUNT_LIMIT = 1000;

type Stage = Record<string, unknown>;

/** Not the runs a cheat was used in (#485): neither won nor lost. */
const COUNTS: Stage = { invalid: { $ne: true } };

/** What the run stats read of a match a server plays now. */
export interface RunningMatch {
	mode: string;
	runId?: string | null;
	serverId: string;
	startedAt: string;
}

/**
 * The rows of runs that are still played. A run is reported from its first
 * wave on, so until it ends its rows look like a lost run's. The mercs of an
 * Expedition report sessions of their own: there the time tells.
 */
export function stillPlayed(running: readonly RunningMatch[]): Stage[] {
	return running.map(({ mode, runId, serverId, startedAt }) => ({
		completed: { $ne: true },
		serverId,
		...(runId && mode !== "expedition"
			? { runId }
			: { syncedAt: { $gte: new Date(startedAt) } }),
	}));
}

/** The rows that count, without the runs still played. */
function ended(playing: readonly Stage[]): Stage {
	return playing.length > 0 ? { ...COUNTS, $nor: playing } : COUNTS;
}

/** Which merc rows an answer reads. */
export function competitiveMatch(
	scope: CompetitiveScope,
	id: string | null,
	playing: readonly Stage[] = []
): Stage {
	// Blitz starts at a late wave: its clears and times are not comparable.
	// An Expedition and the Gauntlet never end: there is no clear to miss.
	const match: Stage = {
		...ended(playing),
		mode: { $ne: "expedition" },
		playlistId: { $nin: ["blitz", "gauntlet"] },
	};
	if (id === null) {
		return match;
	}
	if (scope === "player") {
		match.steamId = id;
	} else if (scope === "mission") {
		match.missionId = id;
	} else {
		match.map = id;
	}
	return match;
}

/** A merc row that counts as a clear: the merc played the run to its end. */
const MERC_CLEARED: Stage = { $eq: ["$completed", true] };

/**
 * A merc row of a run the squad cleared, also when this merc joined late. A
 * won Raid, Escort, Civilian or Fort run (`objectiveWin`) cleared no mission.
 */
const SQUAD_CLEARED: Stage = {
	$or: [
		MERC_CLEARED,
		{
			$and: [{ $eq: ["$squadCompleted", true] }, { $not: ["$objectiveWin"] }],
		},
	],
};

/** A lost run fell on the wave it reached: the ones before it were cleared. */
const WAVES_BY_REACHED: Stage = {
	$cond: [
		{ $eq: ["$cleared", 1] },
		"$wave",
		{ $max: [0, { $subtract: ["$wave", 1] }] },
	],
};

/**
 * The waves a run cleared. An endless run reports the waves it survived, all
 * of them cleared. Blitz starts at a late wave, so there the waves its mercs
 * were credited with count; a run of an old plugin names none.
 */
const WAVES_CLEARED: Stage = {
	$switch: {
		branches: [
			{
				case: {
					$or: [
						{ $eq: ["$mode", "expedition"] },
						{ $eq: ["$playlistId", "gauntlet"] },
					],
				},
				then: "$wave",
			},
			{
				case: { $gt: [{ $size: "$blitzWaves" }, 0] },
				then: { $size: "$blitzWaves" },
			},
		],
		default: WAVES_BY_REACHED,
	},
};

/**
 * Newest rows first, at most RUN_ROW_LIMIT, then one document per run.
 * `cleared` says when a merc row makes its run a clear.
 */
function runStages(match: Stage, cleared: Stage = SQUAD_CLEARED): Stage[] {
	return [
		{ $match: match },
		{ $sort: { syncedAt: -1 } },
		{ $limit: RUN_ROW_LIMIT },
		{
			$group: {
				_id: { runId: RUN_OF_ROW, serverId: "$serverId" },
				// The waves each merc was credited with, on Blitz alone.
				blitzWaves: {
					$push: {
						$cond: [
							{ $eq: ["$playlistId", "blitz"] },
							{ $ifNull: ["$wavesCompleted", []] },
							[],
						],
					},
				},
				cleared: { $max: { $cond: [cleared, 1, 0] } },
				// A merc played it from start to clear: its time is a clear time.
				completed: { $max: { $cond: [MERC_CLEARED, 1, 0] } },
				durationSeconds: { $max: { $ifNull: ["$durationSeconds", 0] } },
				lastPlayedAt: { $max: "$syncedAt" },
				map: { $first: "$map" },
				mercs: { $addToSet: "$steamId" },
				// Each merc row is one merc's time in the run.
				mercSeconds: { $sum: { $ifNull: ["$durationSeconds", 0] } },
				missionId: { $first: "$missionId" },
				mode: { $first: "$mode" },
				playlistId: { $first: "$playlistId" },
				robots: { $sum: { $ifNull: ["$robots", 0] } },
				wave: { $max: WAVE_OF_ROW },
			},
		},
		{
			$addFields: {
				// Every wave once, however many mercs cleared it.
				blitzWaves: {
					$reduce: {
						in: { $setUnion: ["$$value", "$$this"] },
						initialValue: [],
						input: "$blitzWaves",
					},
				},
				// A clear with no time reported is a clear without a time.
				clearSeconds: {
					$cond: [
						{
							$and: [
								{ $eq: ["$completed", 1] },
								{ $gt: ["$durationSeconds", 0] },
							],
						},
						"$durationSeconds",
						null,
					],
				},
			},
		},
		{ $addFields: { wavesCleared: WAVES_CLEARED } },
	];
}

const COMPETITIVE_GROUP = {
	attempts: { $sum: 1 },
	averageClearSeconds: { $avg: "$clearSeconds" },
	bestClearSeconds: { $min: "$clearSeconds" },
	clears: { $sum: "$cleared" },
} as const;

/** Win ratio and clear times: overall, by mission and by map. */
export function competitivePipeline(
	scope: CompetitiveScope,
	id: string | null,
	playing: readonly Stage[] = []
): Stage[] {
	const lines = (key: string, extra: Stage = {}): Stage[] => [
		{ $group: { _id: key, ...COMPETITIVE_GROUP, ...extra } },
		{ $sort: { attempts: -1, _id: 1 } },
		{ $limit: COMPETITIVE_LINE_LIMIT },
	];
	return [
		// A merc's own ratio counts only the clears they played from the start.
		...runStages(
			competitiveMatch(scope, id, playing),
			scope === "player" ? MERC_CLEARED : SQUAD_CLEARED
		),
		{
			$facet: {
				maps: lines("$map"),
				missions: lines("$missionId", { map: { $first: "$map" } }),
				overall: [{ $group: { _id: null, ...COMPETITIVE_GROUP } }],
			},
		},
	];
}

/** Totals by map, or by mission on one map, with the mercs counted apart. */
export function mapTotalsPipeline(
	map: string | null,
	playing: readonly Stage[] = []
): Stage[] {
	const totals = {
		clears: { $sum: "$cleared" },
		lastPlayedAt: { $max: "$lastPlayedAt" },
		mercSeconds: { $sum: "$mercSeconds" },
		robotsDestroyed: { $sum: "$robots" },
		runs: { $sum: 1 },
		wavesCleared: { $sum: "$wavesCleared" },
	};
	const mercsBy = (key: string): Stage[] => [
		{ $unwind: "$mercs" },
		{ $group: { _id: { key, steamId: "$mercs" } } },
		{ $group: { _id: "$_id.key", mercs: { $sum: 1 } } },
		{ $limit: MERC_COUNT_LIMIT },
	];
	const facet: Record<string, Stage[]> = {
		mapMercs: mercsBy("$map"),
		maps: [
			{ $group: { _id: "$map", ...totals } },
			{ $sort: { runs: -1, _id: 1 } },
			{ $limit: MAP_TOTALS_LIMIT },
		],
		overall: [{ $group: { _id: null, ...totals } }],
		overallMercs: [
			{ $unwind: "$mercs" },
			{ $group: { _id: "$mercs" } },
			{ $count: "mercs" },
		],
	};
	if (map !== null) {
		facet.missions = [
			{ $group: { _id: "$missionId", ...totals } },
			{ $sort: { runs: -1, _id: 1 } },
			{ $limit: COMPETITIVE_LINE_LIMIT },
		];
		facet.missionMercs = mercsBy("$missionId");
	}
	// Blitz runs are real runs: they count in the totals.
	return [
		...runStages(map === null ? ended(playing) : { ...ended(playing), map }),
		{ $facet: facet },
	];
}

/* ------------------------------------------------------------------------ */
/* Shaping the answers                                                      */
/* ------------------------------------------------------------------------ */

type Raw = Record<string, unknown>;

function seconds(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? Math.round(value)
		: null;
}

function rows(value: unknown): Raw[] {
	return Array.isArray(value)
		? value.filter((row): row is Raw => typeof row === "object" && row !== null)
		: [];
}

function isoDate(value: unknown): string | null {
	if (value instanceof Date && !Number.isNaN(value.getTime())) {
		return value.toISOString();
	}
	if (typeof value === "string" && !Number.isNaN(Date.parse(value))) {
		return new Date(value).toISOString();
	}
	return null;
}

/** One grouped row as a line; `map` is null for the overall line. */
export function competitiveLine(
	raw: Raw | undefined,
	key: string,
	map: string | null
): CompetitiveLine {
	const attempts = whole(raw?.attempts);
	const clears = Math.min(whole(raw?.clears), attempts);
	return {
		attempts,
		averageClearSeconds: clears > 0 ? seconds(raw?.averageClearSeconds) : null,
		bestClearSeconds: clears > 0 ? seconds(raw?.bestClearSeconds) : null,
		clears,
		key,
		map,
		winRatio: winRatio(clears, attempts),
	};
}

function keyOf(raw: Raw): string | null {
	return typeof raw._id === "string" && raw._id.length > 0 ? raw._id : null;
}

/** The `$facet` document of `competitivePipeline` as the answer. */
export function shapeCompetitive(
	facet: Raw | undefined,
	scope: CompetitiveScope,
	id: string | null,
	now: Date
): CompetitiveStats {
	const lines = (
		value: unknown,
		mapOf: (raw: Raw, key: string) => string | null
	) =>
		rows(value)
			.flatMap((raw) => {
				const key = keyOf(raw);
				return key ? [competitiveLine(raw, key, mapOf(raw, key))] : [];
			})
			.slice(0, COMPETITIVE_LINE_LIMIT);
	return {
		generatedAt: now.toISOString(),
		id,
		maps: lines(facet?.maps, (_raw, key) => key),
		missions: lines(facet?.missions, (raw) =>
			typeof raw.map === "string" ? raw.map : null
		),
		overall: competitiveLine(rows(facet?.overall)[0], "all", null),
		scope,
	};
}

function runTotals(raw: Raw | undefined, mercs: number): RunTotals {
	const runs = whole(raw?.runs);
	return {
		...emptyRunTotals(),
		clears: Math.min(whole(raw?.clears), runs),
		lastPlayedAt: isoDate(raw?.lastPlayedAt),
		mercSeconds: whole(raw?.mercSeconds),
		robotsDestroyed: whole(raw?.robotsDestroyed),
		runs,
		uniqueMercs: mercs,
		wavesCleared: whole(raw?.wavesCleared),
	};
}

function mercCounts(value: unknown): Map<string, number> {
	const counts = new Map<string, number>();
	for (const raw of rows(value)) {
		const key = keyOf(raw);
		if (key) {
			counts.set(key, whole(raw.mercs));
		}
	}
	return counts;
}

function mapLines(facet: Raw | undefined): MapTotals[] {
	const mercs = mercCounts(facet?.mapMercs);
	return rows(facet?.maps)
		.flatMap((raw) => {
			const map = keyOf(raw);
			return map ? [{ map, ...runTotals(raw, mercs.get(map) ?? 0) }] : [];
		})
		.slice(0, MAP_TOTALS_LIMIT);
}

/** The `$facet` document of `mapTotalsPipeline(null)` as the answer. */
export function shapeMapTotalsBoard(
	facet: Raw | undefined,
	now: Date
): MapTotalsBoard {
	return {
		generatedAt: now.toISOString(),
		maps: mapLines(facet),
		total: runTotals(
			rows(facet?.overall)[0],
			whole(rows(facet?.overallMercs)[0]?.mercs)
		),
	};
}

/** The `$facet` document of `mapTotalsPipeline(map)` as the answer. */
export function shapeMapTotalsSheet(
	facet: Raw | undefined,
	map: string,
	now: Date
): MapTotalsSheet {
	const mercs = mercCounts(facet?.missionMercs);
	const missions: MissionTotals[] = rows(facet?.missions)
		.flatMap((raw) => {
			const mission = keyOf(raw);
			return mission
				? [{ mission, ...runTotals(raw, mercs.get(mission) ?? 0) }]
				: [];
		})
		.slice(0, COMPETITIVE_LINE_LIMIT);
	return {
		generatedAt: now.toISOString(),
		map: {
			map,
			...runTotals(
				rows(facet?.overall)[0],
				whole(rows(facet?.overallMercs)[0]?.mercs)
			),
		},
		missions,
	};
}

/* ------------------------------------------------------------------------ */
/* The in-memory cache                                                      */
/* ------------------------------------------------------------------------ */

/**
 * Answers kept for a short time by key. At most `maxEntries` are held: a new
 * key past that drops the oldest, so asking for many players cannot grow it
 * without end.
 */
export class TtlCache<V> {
	readonly #entries = new Map<string, { expiresAt: number; value: V }>();

	constructor(
		readonly ttlMs: number,
		readonly maxEntries: number
	) {}

	get(key: string, now: number): V | undefined {
		const entry = this.#entries.get(key);
		if (!entry) {
			return;
		}
		if (entry.expiresAt <= now) {
			this.#entries.delete(key);
			return;
		}
		return entry.value;
	}

	set(key: string, value: V, now: number): void {
		this.#entries.delete(key);
		while (this.#entries.size >= this.maxEntries) {
			const oldest = this.#entries.keys().next();
			if (oldest.done) {
				break;
			}
			this.#entries.delete(oldest.value);
		}
		this.#entries.set(key, { expiresAt: now + this.ttlMs, value });
	}

	get size(): number {
		return this.#entries.size;
	}
}
