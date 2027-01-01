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
import { emptyLevels, readLevels } from "../levels-store";
import { seasonOverXpOf, XP_FIELDS } from "../progress-reads";
import { Database } from "../services/database";
import {
	findLatestServerProgress,
	findSteamIdForUser,
	readRenownConfig,
} from "../store";
import { seasonInForce } from "../tunables-store";

// Levels: career prestige, season stars, class levels and weapon levels,
// with each class's and weapon's stats. Milestones are paid when a game
// server syncs (see routes/game-server.ts and levels-store.ts); these routes
// only read. Both answer the LevelsAnswer of `@renown/game-data`
// levels-answer.ts, counts included: the public player page shows them.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const PUBLIC = {
	"Cache-Control": "public, max-age=15, stale-while-revalidate=60",
};

const UNAVAILABLE = "Levels are not available right now";

const steamIdSchema = z.string().regex(/^[0-9]{17}$/);

function careerXpOf(row: unknown): number {
	const xp =
		typeof row === "object" && row !== null
			? (row as { xp?: unknown }).xp
			: undefined;
	const career =
		typeof xp === "object" && xp !== null
			? (xp as { career?: unknown }).career
			: undefined;
	return typeof career === "number" && Number.isFinite(career) ? career : 0;
}

/** One merc's levels, with the season in force and their latest career XP. */
const levelsOf = Effect.fn("levelsOf")(function* (steamId: string) {
	const database = yield* Database;
	const config = yield* readRenownConfig;
	const values = effectiveTunables(config);
	const now = new Date(yield* Clock.currentTimeMillis);
	const seasonNumber = seasonInForce(config, now).number;
	const latest = yield* findLatestServerProgress(
		steamId,
		seasonNumber,
		XP_FIELDS
	).pipe(orUnavailable(UNAVAILABLE));
	return yield* database
		.run((db) =>
			readLevels(
				db,
				steamId,
				{
					latestCareerXp: careerXpOf(latest),
					seasonNumber,
					seasonOverXp: seasonOverXpOf(latest, seasonNumber),
				},
				values
			)
		)
		.pipe(orUnavailable(UNAVAILABLE));
});

export function registerLevelRoutes(app: Hono<AppEnv>): void {
	// The signed-in merc's own levels.
	app.get(
		"/api/renown/levels",
		route(
			Effect.fn("GET /api/renown/levels")(function* (c) {
				const session = yield* requireSession(c, PRIVATE);
				const steamId = yield* findSteamIdForUser(session.user.id);
				if (!steamId) {
					const values = effectiveTunables(yield* readRenownConfig);
					return c.json(emptyLevels(values), 200, PRIVATE);
				}
				return c.json(yield* levelsOf(steamId), 200, PRIVATE);
			})
		)
	);

	// Any merc's levels, for the public player page.
	app.get(
		"/api/renown/levels/player/:steamId",
		route(
			Effect.fn("GET /api/renown/levels/player/:steamId")(function* (c) {
				const steamId = yield* decode(
					steamIdSchema,
					c.req.param("steamId"),
					400,
					"Invalid Steam ID"
				);
				return c.json(yield* levelsOf(steamId), 200, PUBLIC);
			})
		)
	);
}
