import { Effect } from "effect";
import type { CreateIndexesOptions, IndexSpecification } from "mongodb";

import { LOADOUT_COLLECTION } from "./loadout-store";
import { Database } from "./services/database";

/** Collection, index keys and options of each read index. */
const READ_INDEXES: readonly (readonly [
	string,
	IndexSpecification,
	CreateIndexesOptions?,
])[] = [
	// Recent matches, live servers, a player's latest progress.
	["renown_run_sessions", { syncedAt: -1 }],
	// A player's own latest runs (the friends list's runs together).
	["renown_run_sessions", { steamId: 1, syncedAt: -1 }],
	["renown_server_heartbeats", { syncedAt: -1 }],
	["renown_server_progress", { syncedAt: -1 }],
	["renown_server_progress", { steamId: 1, syncedAt: -1 }],
	// Ranked leaderboards.
	// biome-ignore assist/source/useSortedKeys: index key order matters
	["renown_leaderboard_entries", { scope: 1, value: -1, updatedAt: 1 }],
	// A merc's stored loadout, one document per SteamID64.
	[LOADOUT_COLLECTION, { steamId: 1 }, { unique: true }],
];

/**
 * Indexes for the public read paths. The server creates them in the
 * background at start, so a slow database never delays the first answer.
 */
export const ensureReadIndexes = Effect.gen(function* () {
	const database = yield* Database;
	const [, failed] = yield* Effect.partition(
		READ_INDEXES.map(([collection, keys, options]) =>
			database.run((db) => db.collection(collection).createIndex(keys, options))
		),
		(createIndex) => createIndex,
		{ concurrency: "unbounded" }
	);
	if (failed.length > 0) {
		yield* Effect.logWarning(
			`Renown could not create ${failed.length} read indexes`
		);
	}
});
