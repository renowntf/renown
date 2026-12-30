import {
	foldModeRecords,
	MODE_RECORD_PLAYLISTS,
	MODE_RECORD_WEEK_MS,
	MODE_RUN_FIELDS,
	type ModeRecordSpan,
	type ModeRecordsAnswer,
	type ModeRunRow,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { RUN_SESSIONS } from "./run-stats";
import { withSteamNames } from "./steam-names";

// Mode records (game-data mode-records.ts): each mode's records, folded from
// its run rows in `renown_run_sessions` (one per merc and run). The route is
// routes/mode-records.ts.

/** Rows read per mode, newest first: far more than any mode has today. */
const ROWS_PER_MODE = 50_000;

const PROJECTION = Object.fromEntries(
	MODE_RUN_FIELDS.map((field) => [field, 1])
);

/** The records with each merc's Steam name (steam-names.ts). */
export function nameModeRecords(
	records: ModeRecordsAnswer
): Effect.Effect<ModeRecordsAnswer> {
	const mercs = records.modes.flatMap((mode) =>
		mode.boards.flatMap((board) => board.rows.flatMap((row) => row.squad))
	);
	return Effect.map(withSteamNames(mercs), (named) => {
		const nameOf = new Map(
			named.map((merc) => [merc.steamId, merc.displayName])
		);
		return {
			...records,
			modes: records.modes.map((mode) => ({
				...mode,
				boards: mode.boards.map((board) => ({
					...board,
					rows: board.rows.map((row) => ({
						...row,
						squad: row.squad.map((merc) => ({
							...merc,
							displayName: nameOf.get(merc.steamId) ?? merc.displayName,
						})),
					})),
				})),
			})),
		};
	});
}

/** All time, or the runs reported in the seven days before `now`. */
export async function readModeRecords(
	db: Db,
	span: ModeRecordSpan,
	now: number
): Promise<ModeRecordsAnswer> {
	const rows = db.collection<ModeRunRow>(RUN_SESSIONS);
	const since =
		span === "week"
			? { syncedAt: { $gte: new Date(now - MODE_RECORD_WEEK_MS) } }
			: {};
	const perMode = await Promise.all(
		MODE_RECORD_PLAYLISTS.map((playlistId) =>
			rows
				// Not the runs a cheat was used in (#485).
				.find(
					{ ...since, invalid: { $ne: true }, playlistId },
					{ projection: PROJECTION }
				)
				.sort({ syncedAt: -1 })
				.limit(ROWS_PER_MODE)
				.toArray()
		)
	);
	return foldModeRecords(perMode.flat(), span);
}

/** The index the records read by. */
export function ensureModeRecordsIndex(db: Db): Promise<string> {
	return db
		.collection(RUN_SESSIONS)
		.createIndex({ playlistId: 1, syncedAt: -1 });
}
