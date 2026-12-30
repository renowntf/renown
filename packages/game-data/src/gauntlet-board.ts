// Gauntlet, part 4: the Gauntlet board on Records, the deepest runs of the
// week and of all time. A Gauntlet run is stored like every run, one row per
// merc in `renown_run_sessions` with `playlistId: "gauntlet"`, and its depth
// is the waves the squad cleared. The API folds the rows into runs with
// foldGauntletRuns (GET /api/renown/gauntlet/board) and the site reads the
// answer with parseGauntletBoard. A run on a generated mission
// (gauntlet-procgen.ts) carries its seed, so the board can show it and list
// the runs of one seed; runs from before generated missions have none.

import { gauntletStars } from "./gauntlet";
import { GAUNTLET_SEED_PATTERN } from "./gauntlet-seed";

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
	/** When this merc's row first had that depth; none on an older row. */
	depthAt?: Date | string | null;
	durationSeconds?: number | null;
	/** The generated mission's seed (8 characters); none on a stock one. */
	seed?: string | null;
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
	/** The generated mission's seed, null for a run on a stock mission. */
	seed: string | null;
	squad: readonly GauntletBoardMerc[];
}

export interface GauntletBoardAnswer {
	/** The Gauntlet week the "today" board covers ("week-2969"). The names
	 * dayKey and today stay for the API; the window is now a week. */
	dayKey: string;
	/** The seed the boards are narrowed to, null for every run. */
	seed: string | null;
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

function seedOf(value: unknown): string | null {
	return typeof value === "string" && GAUNTLET_SEED_PATTERN.test(value)
		? value
		: null;
}

function iso(value: Date | string): string {
	return value instanceof Date ? value.toISOString() : value;
}

/** When the run got to its depth: the first of its rows to have it (#696). */
function reachedAt(run: GauntletBoardRun, rows: readonly GauntletRunRow[]) {
	const times = rows.flatMap((row) =>
		row.depthAt && whole(row.depth) === run.depth ? [iso(row.depthAt)] : []
	);
	return times.sort((a, b) => a.localeCompare(b))[0] ?? run.at;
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
					seed: seedOf(row.seed),
					squad: [],
					stars: 0,
				},
			});
			continue;
		}
		seen.rows.push(row);
		seen.run.depth = Math.max(seen.run.depth, depth);
		seen.run.seconds = Math.max(seen.run.seconds, whole(row.durationSeconds));
		seen.run.seed ??= seedOf(row.seed);
		if (at > seen.run.at) {
			seen.run.at = at;
		}
	}
	return [...runs.values()]
		.map(({ run, rows: mercs }) => ({
			reached: reachedAt(run, mercs),
			run: {
				...run,
				squad: [...mercs]
					.sort((a, b) => whole(b.depth) - whole(a.depth))
					.map((row) => ({
						classId: row.classId ?? null,
						displayName: row.displayName || `Merc ${row.steamId.slice(-4)}`,
						steamId: row.steamId,
					})),
				stars: gauntletStars(run.depth),
			},
		}))
		.filter(({ run }) => run.depth > 0)
		.sort(
			(a, b) => b.run.depth - a.run.depth || a.reached.localeCompare(b.reached)
		)
		.slice(0, limit)
		.map(({ run }) => run);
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
				seed: seedOf(raw.seed),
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
		seed: seedOf(value.seed),
		today: parseRuns(value.today),
	};
}
