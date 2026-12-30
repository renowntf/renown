import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import {
	achievementReading,
	emptyAchievementProgress,
	readAchievementProgress,
} from "../achievement-store";
import {
	type AppEnv,
	decode,
	orUnavailable,
	requireSession,
	route,
} from "../http";
import { Database } from "../services/database";
import { findSteamIdForUser, readRenownConfig } from "../store";

// Achievements: where a merc stands on every coin. The catalog, the goals
// and the answer's shape are in `@renown/game-data` (achievements.ts,
// achievement-progress.ts). Coins are struck and paid when a game server
// syncs (see routes/game-server.ts); these routes only read.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const PUBLIC = {
	"Cache-Control": "public, max-age=15, stale-while-revalidate=60",
};

const UNAVAILABLE = "Achievements are not available right now";

const steamIdSchema = z.string().regex(/^[0-9]{17}$/);

export function registerAchievementRoutes(app: Hono<AppEnv>): void {
	// The signed-in merc's own coins.
	app.get(
		"/api/renown/achievements",
		route(
			Effect.fn("GET /api/renown/achievements")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c, PRIVATE);
				const steamId = yield* findSteamIdForUser(session.user.id);
				if (!steamId) {
					return c.json(emptyAchievementProgress(null), 200, PRIVATE);
				}
				const reading = achievementReading(
					yield* readRenownConfig,
					new Date(yield* Clock.currentTimeMillis)
				);
				const progress = yield* database
					.run((db) => readAchievementProgress(db, steamId, reading))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(progress, 200, PRIVATE);
			})
		)
	);

	// Any merc's coins. A merc with nothing counted has none.
	app.get(
		"/api/renown/achievements/player/:steamId",
		route(
			Effect.fn("GET /api/renown/achievements/player/:steamId")(function* (c) {
				const database = yield* Database;
				const steamId = yield* decode(
					steamIdSchema,
					c.req.param("steamId"),
					400,
					"Invalid Steam ID"
				);
				const reading = achievementReading(
					yield* readRenownConfig,
					new Date(yield* Clock.currentTimeMillis)
				);
				const progress = yield* database
					.run((db) => readAchievementProgress(db, steamId, reading))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(progress, 200, PUBLIC);
			})
		)
	);
}
