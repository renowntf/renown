// Run stats: what every reported run adds up to. The API reads them from the
// runs game servers report (one row per merc and run) and the site shows them
// on a map's records page.
//
//   GET /api/renown/stats/competitive?scope=mission|map|player&id=...
//       win ratio, attempts and clear times (CompetitiveStats)
//   GET /api/renown/stats/maps            totals for every map (MapTotalsBoard)
//   GET /api/renown/stats/maps/:map       one map and its missions (MapTotalsSheet)
//
// A run counts once however many mercs played it. Blitz starts at a late
// wave, and an Expedition and the Gauntlet never end, so their runs stay out
// of win ratios and clear times (not out of the totals).

export const COMPETITIVE_SCOPES = ["mission", "map", "player"] as const;
export type CompetitiveScope = (typeof COMPETITIVE_SCOPES)[number];

/** Win ratio and clear times of one mission, one map, or all of them. */
export interface CompetitiveLine {
	attempts: number;
	/** Mean clear time of the completed runs, whole seconds. */
	averageClearSeconds: number | null;
	bestClearSeconds: number | null;
	clears: number;
	/** The mission id (as runs report it), the map id, or "all". */
	key: string;
	/** The map a mission line is on; a map line's own id; null for "all". */
	map: string | null;
	/** clears / attempts, 0 to 1. */
	winRatio: number;
}

export interface CompetitiveStats {
	generatedAt: string;
	/** The mission, map or Steam id asked for; null for every run. */
	id: string | null;
	/** Most attempted first, at most COMPETITIVE_LINE_LIMIT. */
	maps: CompetitiveLine[];
	missions: CompetitiveLine[];
	overall: CompetitiveLine;
	scope: CompetitiveScope;
}

/** Totals of one map, one mission, or every run. */
export interface RunTotals {
	clears: number;
	/** The last time a run here reported, ISO; null before the first. */
	lastPlayedAt: string | null;
	/**
	 * Time all mercs spent in these runs together, in seconds: each merc's
	 * run counts once, so six mercs in a ten-minute run add an hour.
	 */
	mercSeconds: number;
	robotsDestroyed: number;
	runs: number;
	/** Null: runs do not report tanks yet. */
	tanksDestroyed: number | null;
	uniqueMercs: number;
	wavesCleared: number;
}

export interface MapTotals extends RunTotals {
	map: string;
}

export interface MissionTotals extends RunTotals {
	mission: string;
}

export interface MapTotalsBoard {
	generatedAt: string;
	/** Most runs first, at most MAP_TOTALS_LIMIT. */
	maps: MapTotals[];
	total: RunTotals;
}

export interface MapTotalsSheet {
	generatedAt: string;
	map: MapTotals;
	missions: MissionTotals[];
}

export const COMPETITIVE_LINE_LIMIT = 50;
export const MAP_TOTALS_LIMIT = 100;

/** clears / attempts, rounded to three places; 0 with no attempts. */
export function winRatio(clears: number, attempts: number): number {
	if (!(attempts > 0)) {
		return 0;
	}
	return Math.round((Math.min(clears, attempts) / attempts) * 1000) / 1000;
}

export function emptyRunTotals(): RunTotals {
	return {
		clears: 0,
		lastPlayedAt: null,
		mercSeconds: 0,
		robotsDestroyed: 0,
		runs: 0,
		tanksDestroyed: null,
		uniqueMercs: 0,
		wavesCleared: 0,
	};
}
