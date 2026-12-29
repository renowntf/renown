// Reads a game server's saved records for tools/grant-token-makegood.ts: a copy
// of its addons/sourcemod/data/sqlite folder. SourceMod keeps the cookies in
// clientprefs-sqlite.sq3; the plugin keeps the drop history in renown.sq3
// (renown/database.inc).

import { Database } from "bun:sqlite";
import { join } from "node:path";

import {
	LOST_TOKENS_FIXED_AT,
	type PickedUpTokens,
	type SavedCookie,
	type ServerRecords,
} from "../apps/server/src/token-makegood";

/** One game server's token cookies and token drops from before the fix. */
export function readServerRecords(folder: string): ServerRecords {
	const prefs = new Database(join(folder, "clientprefs-sqlite.sq3"), {
		readonly: true,
	});
	const renown = new Database(join(folder, "renown.sq3"), { readonly: true });
	try {
		return {
			cookies: prefs
				.query<SavedCookie, []>(
					`SELECT sm_cookies.name AS name,
						sm_cookie_cache.player AS player,
						CAST(sm_cookie_cache.value AS TEXT) AS value
					FROM sm_cookie_cache
					JOIN sm_cookies ON sm_cookies.id = sm_cookie_cache.cookie_id
					WHERE sm_cookies.name LIKE 'renown%token%'`
				)
				.all(),
			pickedUp: renown
				.query<PickedUpTokens, [number]>(
					`SELECT steam_id AS steamId, COUNT(*) AS tokens
					FROM drop_ledger
					WHERE kind IN ('class-token', 'weapon-token') AND picked_at < ?
					GROUP BY steam_id`
				)
				.all(LOST_TOKENS_FIXED_AT.getTime() / 1000),
		};
	} finally {
		prefs.close();
		renown.close();
	}
}
