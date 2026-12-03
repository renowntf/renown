import { effectiveTunables } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import {
	type AppEnv,
	decode,
	orUnavailable,
	requireSession,
	route,
} from "../http";
import { readServiceStanding } from "../service-store";
import { Database } from "../services/database";
import { findSteamIdForUser, readRenownConfig } from "../store";
import { serviceStandingWith } from "../tunables-store";

// Years of Service: how long a merc has served and the club badges it earned
// (One-Year Club, Two-Year Club and on). Badges are struck and paid when a
// game server syncs (see routes/game-server.ts); these routes only read.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const PUBLIC = {
	"Cache-Control": "public, max-age=60, stale-while-revalidate=300",
};

const UNAVAILABLE = "Years of service are not available right now";

const steamIdSchema = z.string().regex(/^[0-9]{17}$/);

export function registerServiceRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/service",
		route(
			Effect.fn("GET /api/renown/service")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c, PRIVATE);
				const steamId = yield* findSteamIdForUser(session.user.id);
				const now = new Date(yield* Clock.currentTimeMillis);
				const standing = yield* database
					.run((db) =>
						readServiceStanding(
							db,
							{ accountId: session.user.id, steamId: steamId ?? null },
							now
						)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				const values = effectiveTunables(yield* readRenownConfig);
				return c.json(serviceStandingWith(standing, values), 200, PRIVATE);
			})
		)
	);

	app.get(
		"/api/renown/service/player/:steamId",
		route(
			Effect.fn("GET /api/renown/service/player/:steamId")(function* (c) {
				const database = yield* Database;
				const steamId = yield* decode(
					steamIdSchema,
					c.req.param("steamId"),
					400,
					"Invalid Steam ID"
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				const standing = yield* database
					.run((db) => readServiceStanding(db, { steamId }, now))
					.pipe(orUnavailable(UNAVAILABLE));
				// The source is the merc's own business; the dates are public,
				// as on a Steam profile.
				const values = effectiveTunables(yield* readRenownConfig);
				return c.json(
					{ ...serviceStandingWith(standing, values), source: null },
					200,
					PUBLIC
				);
			})
		)
	);
}
