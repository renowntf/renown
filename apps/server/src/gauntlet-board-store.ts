import {
	foldGauntletRuns,
	GAUNTLET_BOARD_LIMIT,
	type GauntletBoardAnswer,
	type GauntletBoardRun,
	type GauntletRunRow,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { RUN_SESSIONS } from "./run-stats";
import { withSteamNames } from "./steam-names";

// The Gauntlet board (game-data gauntlet-board.ts): the deepest Gauntlet runs
// of the week and of all time, read from the run rows in
// `renown_run_sessions` (one per merc and run, `depth` set for Gauntlet
// runs, `seed` for runs on a generated mission). The route is
// routes/gauntlet.ts.

/** Merc rows read per board before folding: enough for every top run. */
const ROWS_PER_BOARD = GAUNTLET_BOARD_LIMIT * 12;

type RowFilter = Record<string, unknown>;

/** The Gauntlet's rows, not those of a run a cheat was used in (#485). */
const COUNTS: RowFilter = { invalid: { $ne: true }, playlistId: "gauntlet" };

async function boardRuns(
	db: Db,
	filter: RowFilter
): Promise<GauntletBoardRun[]> {
	const rows = db.collection<GauntletRunRow>(RUN_SESSIONS);
	const deepest = await rows
		.find({ ...filter, ...COUNTS, depth: { $gt: 0 } })
		.sort({ depth: -1 })
		.limit(ROWS_PER_BOARD)
		.toArray();
	const top = foldGauntletRuns(deepest);
	if (top.length === 0) {
		return [];
	}
	// Every merc of those runs, also the ones who fell out earlier.
	const keys = new Set(top.map((run) => run.key));
	const squads = await rows
		.find({
			...COUNTS,
			runId: {
				$in: [
					...new Set(top.map((run) => run.key.slice(run.key.indexOf(":") + 1))),
				],
			},
		})
		.toArray();
	return foldGauntletRuns(
		squads.filter((row) => keys.has(`${row.serverId}:${row.runId}`))
	);
}

/**
 * The week's board (runs with a report since `dayStartsAt`) and all time;
 * with a seed, only the runs played on that seed's mission.
 */
export async function readGauntletBoard(
	db: Db,
	dayKey: string,
	dayStartsAt: Date,
	seed: string | null = null
): Promise<GauntletBoardAnswer> {
	const bySeed: RowFilter = seed ? { seed } : {};
	const [today, allTime] = await Promise.all([
		boardRuns(db, { ...bySeed, syncedAt: { $gte: dayStartsAt } }),
		boardRuns(db, bySeed),
	]);
	return { allTime, dayKey, seed, today };
}

/** The board with each merc's Steam name (steam-names.ts). */
export function nameGauntletBoard(
	board: GauntletBoardAnswer
): Effect.Effect<GauntletBoardAnswer> {
	const mercs = [...board.today, ...board.allTime].flatMap((run) => run.squad);
	return Effect.map(withSteamNames(mercs), (named) => {
		const nameOf = new Map(
			named.map((merc) => [merc.steamId, merc.displayName])
		);
		const withNames = (runs: readonly GauntletBoardRun[]) =>
			runs.map((run) => ({
				...run,
				squad: run.squad.map((merc) => ({
					...merc,
					displayName: nameOf.get(merc.steamId) ?? merc.displayName,
				})),
			}));
		return {
			...board,
			allTime: withNames(board.allTime),
			today: withNames(board.today),
		};
	});
}

/** The indexes the board reads by. */
export async function ensureGauntletBoardIndex(db: Db): Promise<string> {
	await db
		.collection(RUN_SESSIONS)
		.createIndex({ playlistId: 1, seed: 1, depth: -1 });
	return db.collection(RUN_SESSIONS).createIndex({ playlistId: 1, depth: -1 });
}
