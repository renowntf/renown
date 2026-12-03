import { Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { emptyClassClears, readClassClears } from "../class-clear-store";
import {
	type AppEnv,
	decode,
	orUnavailable,
	requireSession,
	route,
} from "../http";
import { Database } from "../services/database";
import { findSteamIdForUser } from "../store";

// Class clears (game-data class-clears.ts): the waves and missions a merc
// has cleared as each class, by mission, for the mission picker. Clears are
// struck and paid when a game server syncs; these routes only read.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const PUBLIC = {
	"Cache-Control": "public, max-age=15, stale-while-revalidate=60",
};

const UNAVAILABLE = "Class clears are not available right now";

const steamIdSchema = z.string().regex(/^[0-9]{17}$/);

export function registerClassClearRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/class-clears",
		route(
			Effect.fn("GET /api/renown/class-clears")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c, PRIVATE);
				const steamId = yield* findSteamIdForUser(session.user.id);
				if (!steamId) {
					return c.json(emptyClassClears(null), 200, PRIVATE);
				}
				const standing = yield* database
					.run((db) => readClassClears(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(standing, 200, PRIVATE);
			})
		)
	);

	app.get(
		"/api/renown/class-clears/player/:steamId",
		route(
			Effect.fn("GET /api/renown/class-clears/player/:steamId")(function* (c) {
				const database = yield* Database;
				const steamId = yield* decode(
					steamIdSchema,
					c.req.param("steamId"),
					400,
					"Invalid Steam ID"
				);
				const standing = yield* database
					.run((db) => readClassClears(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(standing, 200, PUBLIC);
			})
		)
	);
}
