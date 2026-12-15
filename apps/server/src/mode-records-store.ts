import {
	foldModeRecords,
	MODE_RECORD_PLAYLISTS,
	MODE_RECORD_WEEK_MS,
	MODE_RUN_FIELDS,
	type ModeRecordSpan,
	type ModeRecordsAnswer,
	type ModeRunRow,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { RUN_SESSIONS } from "./run-stats";

// Mode records (game-data mode-records.ts): each mode's records, folded from
// its run rows in `renown_run_sessions` (one per merc and run). The route is
// routes/mode-records.ts.

/** Rows read per mode, newest first: far more than any mode has today. */
const ROWS_PER_MODE = 50_000;

const PROJECTION = Object.fromEntries(
	MODE_RUN_FIELDS.map((field) => [field, 1])
);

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
				.find({ ...since, playlistId }, { projection: PROJECTION })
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
