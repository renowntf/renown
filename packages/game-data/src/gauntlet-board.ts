// Gauntlet, part 4: the Gauntlet board on Records, the deepest runs of the
// week and of all time. A Gauntlet run is stored like every run, one row per
// merc in `renown_run_sessions` with `playlistId: "gauntlet"`, and its depth
// is the waves the squad cleared. The API folds the rows into runs with
// foldGauntletRuns (GET /api/renown/gauntlet/board) and the site reads the
// answer with parseGauntletBoard.

import { gauntletStars } from "./gauntlet";

/** Runs one board lists. */
export const GAUNTLET_BOARD_LIMIT = 25;

/** One merc row of a Gauntlet run, as stored. */
export interface GauntletRunRow {
	serverId: string;
	runId: string;
	steamId: string;
	displayName?: string | null;
	classId?: string | null;
	map: string;
	/** Waves the squad had cleared when this merc's run ended. */
	depth?: number | null;
	durationSeconds?: number | null;
	syncedAt: Date | string;
}

export interface GauntletBoardMerc {
	steamId: string;
	displayName: string;
	classId: string | null;
}

export interface GauntletBoardRun {
	/** serverId:runId. */
	key: string;
	/** Waves cleared: the deepest any merc of the run reported. */
	depth: number;
	stars: number;
	map: string;
	/** ISO time of the run's last report. */
	at: string;
	seconds: number;
	squad: readonly GauntletBoardMerc[];
}

export interface GauntletBoardAnswer {
	/** The Gauntlet week the "today" board covers ("week-2969"). The names
	 * dayKey and today stay for the API; the window is now a week. */
	dayKey: string;
	today: readonly GauntletBoardRun[];
	allTime: readonly GauntletBoardRun[];
}

/**
 * A Gauntlet run report's depth: the squad's waves cleared when the plugin
 * sends it, else the waves this merc cleared.
 */
export function gauntletRunDepth(run: {
	depth?: number;
	wavesCompleted?: readonly number[];
}): number {
	return whole(run.depth ?? run.wavesCompleted?.length ?? 0);
}

function whole(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.floor(value))
		: 0;
}

function iso(value: Date | string): string {
	return value instanceof Date ? value.toISOString() : value;
}

/**
 * The runs of some merc rows, deepest first (then the earliest to get
 * there), at most `limit`. A run's depth is its deepest row; its squad is
 * every merc row, deepest first.
 */
export function foldGauntletRuns(
	rows: readonly GauntletRunRow[],
	limit: number = GAUNTLET_BOARD_LIMIT
): GauntletBoardRun[] {
	const runs = new Map<
		string,
		{ run: GauntletBoardRun; rows: GauntletRunRow[] }
	>();
	for (const row of rows) {
		const key = `${row.serverId}:${row.runId}`;
		const depth = whole(row.depth);
		const at = iso(row.syncedAt);
		const seen = runs.get(key);
		if (!seen) {
			runs.set(key, {
				rows: [row],
				run: {
					at,
					depth,
					key,
					map: row.map,
					seconds: whole(row.durationSeconds),
					squad: [],
					stars: 0,
				},
			});
			continue;
		}
		seen.rows.push(row);
		seen.run.depth = Math.max(seen.run.depth, depth);
		seen.run.seconds = Math.max(seen.run.seconds, whole(row.durationSeconds));
		if (at > seen.run.at) {
			seen.run.at = at;
		}
	}
	return [...runs.values()]
		.map(({ run, rows: mercs }) => ({
			...run,
			squad: [...mercs]
				.sort((a, b) => whole(b.depth) - whole(a.depth))
				.map((row) => ({
					classId: row.classId ?? null,
					displayName: row.displayName || `Merc ${row.steamId.slice(-4)}`,
					steamId: row.steamId,
				})),
			stars: gauntletStars(run.depth),
		}))
		.filter((run) => run.depth > 0)
		.sort((a, b) => b.depth - a.depth || a.at.localeCompare(b.at))
		.slice(0, limit);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function parseRuns(value: unknown): GauntletBoardRun[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.flatMap((raw) => {
		if (
			!(
				isRecord(raw) &&
				typeof raw.key === "string" &&
				typeof raw.map === "string"
			)
		) {
			return [];
		}
		const squad = Array.isArray(raw.squad)
			? raw.squad.flatMap((merc) =>
					isRecord(merc) && typeof merc.steamId === "string"
						? [
								{
									classId:
										typeof merc.classId === "string" ? merc.classId : null,
									displayName:
										typeof merc.displayName === "string"
											? merc.displayName
											: "",
									steamId: merc.steamId,
								},
							]
						: []
				)
			: [];
		return [
			{
				at: typeof raw.at === "string" ? raw.at : "",
				depth: whole(raw.depth),
				key: raw.key,
				map: raw.map,
				seconds: whole(raw.seconds),
				squad,
				stars: Math.min(5, whole(raw.stars)),
			},
		];
	});
}

/** Reads the API's answer; anything malformed is dropped, never thrown. */
export function parseGauntletBoard(value: unknown): GauntletBoardAnswer | null {
	if (!(isRecord(value) && typeof value.dayKey === "string")) {
		return null;
	}
	return {
		allTime: parseRuns(value.allTime),
		dayKey: value.dayKey,
		today: parseRuns(value.today),
	};
}
