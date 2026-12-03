import { effectiveTunables } from "@renown/game-data";
import { Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { achievementContractRules } from "../achievement-store";
import {
	emptyCollectorStanding,
	readCollectorStanding,
} from "../collector-store";
import {
	type AppEnv,
	decode,
	orUnavailable,
	requireSession,
	route,
} from "../http";
import { Database } from "../services/database";
import { findSteamIdForUser, readRenownConfig } from "../store";

// The Collector level: what a merc's Collector's Book is worth, the
// milestone titles and Collector's red at level 50. Milestones are kept and
// announced when a game server syncs (see routes/game-server.ts); these
// routes only read.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const PUBLIC = {
	"Cache-Control": "public, max-age=15, stale-while-revalidate=60",
};

const UNAVAILABLE = "The Collector level is not available right now";

const steamIdSchema = z.string().regex(/^[0-9]{17}$/);

export function registerCollectorRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/collector",
		route(
			Effect.fn("GET /api/renown/collector")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c, PRIVATE);
				const steamId = yield* findSteamIdForUser(session.user.id);
				if (!steamId) {
					return c.json(emptyCollectorStanding(null), 200, PRIVATE);
				}
				const config = yield* readRenownConfig;
				const rules = achievementContractRules(config);
				const values = effectiveTunables(config);
				const standing = yield* database
					.run((db) => readCollectorStanding(db, steamId, rules, values))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(standing, 200, PRIVATE);
			})
		)
	);

	app.get(
		"/api/renown/collector/player/:steamId",
		route(
			Effect.fn("GET /api/renown/collector/player/:steamId")(function* (c) {
				const database = yield* Database;
				const steamId = yield* decode(
					steamIdSchema,
					c.req.param("steamId"),
					400,
					"Invalid Steam ID"
				);
				const config = yield* readRenownConfig;
				const rules = achievementContractRules(config);
				const values = effectiveTunables(config);
				const standing = yield* database
					.run((db) => readCollectorStanding(db, steamId, rules, values))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(standing, 200, PUBLIC);
			})
		)
	);
}
