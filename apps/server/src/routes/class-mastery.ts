import { Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import {
	type AppEnv,
	decode,
	orUnavailable,
	requireSession,
	route,
} from "../http";
import { emptyClassMastery, readClassMastery } from "../mastery-store";
import { Database } from "../services/database";
import { findSteamIdForUser } from "../store";

// Class mastery: a merc's rank on each class, when each rank was struck, and
// the titles they give ("Pyro Master", "Grand Mercenary"). Ranks are struck
// and paid when a game server syncs (see routes/game-server.ts); these
// routes only read. The signed-in portal answer also carries the ranks as
// `classMastery`.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const PUBLIC = {
	"Cache-Control": "public, max-age=15, stale-while-revalidate=60",
};

const UNAVAILABLE = "Class mastery is not available right now";

const steamIdSchema = z.string().regex(/^[0-9]{17}$/);

export function registerClassMasteryRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/class-mastery",
		route(
			Effect.fn("GET /api/renown/class-mastery")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c, PRIVATE);
				const steamId = yield* findSteamIdForUser(session.user.id);
				if (!steamId) {
					return c.json(emptyClassMastery(null), 200, PRIVATE);
				}
				const standing = yield* database
					.run((db) => readClassMastery(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(standing, 200, PRIVATE);
			})
		)
	);

	app.get(
		"/api/renown/class-mastery/player/:steamId",
		route(
			Effect.fn("GET /api/renown/class-mastery/player/:steamId")(function* (c) {
				const database = yield* Database;
				const steamId = yield* decode(
					steamIdSchema,
					c.req.param("steamId"),
					400,
					"Invalid Steam ID"
				);
				const standing = yield* database
					.run((db) => readClassMastery(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(standing, 200, PUBLIC);
			})
		)
	);
}
