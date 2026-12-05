import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { sackByHeadId } from "../head-sack";
import { bankRunHeads, readHeadBackpack } from "../head-backpack-store";
import {
	type AppEnv,
	orUnavailable,
	refuse,
	requireSession,
	route,
} from "../http";
import type { RenownSyncPayload } from "../renown-sync-schema";
import { Database } from "../services/database";
import { findSteamIdForUser } from "../store";
import { PRIVATE } from "./portal-headers";

// Robot heads (head-backpack-store.ts, game-data robot-heads.ts):
//
//   GET /api/renown/heads   the signed-in merc's backpack (HeadBackpack)
//
// and the banking of a run's sack when a game server's sync carries one.

const NO_STEAM = "Sign in with Steam to see your backpack";
const UNAVAILABLE = "The backpack is not available right now";

export function registerHeadRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/heads",
		route(
			Effect.fn("GET /api/renown/heads")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c, PRIVATE);
				const steamId = yield* findSteamIdForUser(session.user.id);
				if (!steamId) {
					return yield* refuse(404, NO_STEAM, PRIVATE);
				}
				const backpack = yield* database
					.run((db) => readHeadBackpack(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(backpack, 200, PRIVATE);
			})
		)
	);
}

/**
 * Banks the sack a sync carries, once per merc and run. Answers what it came
 * to for the game server, which stops sending the sack once it sees its run
 * id; null when there is none or it could not be banked this time (the sync
 * itself never fails for it, and the next sync brings the sack again).
 */
export function bankSyncHeads(sync: RenownSyncPayload) {
	return Effect.gen(function* () {
		const report = sync.heads;
		if (!report) {
			return null;
		}
		const database = yield* Database;
		const now = new Date(yield* Clock.currentTimeMillis);
		return yield* database
			.run((db) =>
				bankRunHeads(db, {
					now,
					runId: report.runId,
					sack: sackByHeadId(report),
					serverId: sync.serverId,
					steamId: sync.steamId,
				})
			)
			.pipe(
				Effect.tapError(() =>
					Effect.logWarning("Renown could not bank a merc's robot heads")
				),
				Effect.orElseSucceed(() => null)
			);
	});
}
