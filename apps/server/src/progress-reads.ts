import { Effect } from "effect";

import {
	type PublicRunSession,
	publicRunSession,
	type StoredServerProgress,
} from "./domain";
import { orDefault } from "./lib/or-default";
import { Database } from "./services/database";

// What game servers reported: a player's progress snapshots and the matches.

/** The newest progress snapshot any game server reported for a player. */
export const findLatestServerProgress = Effect.fn("findLatestServerProgress")(
	function* (steamId: string) {
		const database = yield* Database;
		const rows = yield* database.run((db) =>
			db
				.collection<StoredServerProgress>("renown_server_progress")
				.find({ steamId })
				.sort({ syncedAt: -1 })
				.limit(1)
				.toArray()
		);
		return rows[0];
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
