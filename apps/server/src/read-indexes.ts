import { Effect } from "effect";
import type { CreateIndexesOptions, IndexSpecification } from "mongodb";

import { INVENTORY_LOG, INVENTORY_LOG_DAYS } from "./inventory-log";
import { LOADOUT_COLLECTION } from "./loadout-store";
import { Database } from "./services/database";
import { STEAM_NAME_KEEP_MS, STEAM_NAMES } from "./steam-name-store";
import { TOKEN_GRANTS } from "./token-grants-model";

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
	// One row per game server. The heartbeat route makes sure of it too,
	// before its first write (game-server-heartbeat.ts).
	["renown_server_heartbeats", { serverId: 1 }, { unique: true }],
	// The live match of a merc. An ended one goes by itself.
	["renown_live_matches", { steamIds: 1, syncedAt: -1 }],
	["renown_live_matches", { expiresAt: 1 }, { expireAfterSeconds: 0 }],
	["renown_server_progress", { syncedAt: -1 }],
	["renown_server_progress", { steamId: 1, syncedAt: -1 }],
	// What a game server sync writes once per key: made here at start, not on
	// every sync.
	["renown_server_progress", { serverId: 1, steamId: 1 }, { unique: true }],
	[
		"renown_leaderboard_entries",
		{ mapId: 1, mode: 1, scope: 1, steamId: 1 },
		{ unique: true },
	],
	[
		"renown_run_sessions",
		{ runId: 1, serverId: 1, steamId: 1 },
		{ unique: true },
	],
	// A merc's payouts a game server has not answered for (payout-delivery.ts).
	["renown_payout_deliveries", { steamId: 1 }],
	// The same for XP owed from the site (xp-grant-delivery.ts).
	["renown_xp_deliveries", { steamId: 1 }],
	// A merc's public Steam name. It goes when no board shows it any more.
	[STEAM_NAMES, { at: 1 }, { expireAfterSeconds: STEAM_NAME_KEEP_MS / 1000 }],
	// A merc's tokens from the site (token-grants.ts).
	[TOKEN_GRANTS, { steamId: 1 }],
	// Ranked leaderboards.
	// biome-ignore assist/source/useSortedKeys: index key order matters
	["renown_leaderboard_entries", { scope: 1, value: -1, updatedAt: 1 }],
	// The Mission board: the lowest time leads, and the older record wins a
	// tie, which the index above cannot give read backwards.
	// biome-ignore assist/source/useSortedKeys: index key order matters
	["renown_leaderboard_entries", { scope: 1, value: 1, updatedAt: 1 }],
	// A merc's stored loadout, one document per SteamID64.
	[LOADOUT_COLLECTION, { steamId: 1 }, { unique: true }],
	// Old lines of the inventory log go by themselves.
	[
		INVENTORY_LOG,
		{ at: 1 },
		{ expireAfterSeconds: INVENTORY_LOG_DAYS * 86_400 },
	],
];

/**
 * Indexes for the public read paths and the game server sync. The server
 * creates them in the background at start, so a slow database never delays
 * the first answer.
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
