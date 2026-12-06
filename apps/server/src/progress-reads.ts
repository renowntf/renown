import { Effect } from "effect";
import type { Db } from "mongodb";

import {
	type PublicRunSession,
	publicRunSession,
	type StoredServerProgress,
} from "./domain";
import { orDefault } from "./lib/or-default";
import { Database } from "./services/database";

// What game servers reported: a player's progress snapshots and the matches.

/** The newest progress snapshot any game server reported for a player. */
export async function latestServerProgress(
	db: Db,
	steamId: string
): Promise<StoredServerProgress | undefined> {
	const rows = await db
		.collection<StoredServerProgress>("renown_server_progress")
		.find({ steamId })
		.sort({ syncedAt: -1 })
		.limit(1)
		.toArray();
	return rows[0];
}

/** `latestServerProgress` as an Effect for handlers. */
export const findLatestServerProgress = Effect.fn("findLatestServerProgress")(
	function* (steamId: string) {
		const database = yield* Database;
		return yield* database.run((db) => latestServerProgress(db, steamId));
	}
);

/** The latest matches. Empty until a server reports a real one. */
export const readRecentRuns = Effect.fn("readRecentRuns")(
	function* (limit: number) {
		const database = yield* Database;
		const rows = yield* database.run((db) =>
			db
				.collection("renown_run_sessions")
				.find({})
				.sort({ syncedAt: -1 })
				.limit(limit)
				.toArray()
		);
		return rows.map((row): PublicRunSession => publicRunSession(row));
	},
	orDefault((): readonly PublicRunSession[] => [])
);
