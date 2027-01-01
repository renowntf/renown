import { effectiveTunables, HONORS_PATH } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import {
	honorDayLine,
	readHonors,
	type StoredHonorDay,
	settleHonorsSometimes,
} from "../honors-store";
import { type AppEnv, orUnavailable, route } from "../http";
import { softly } from "../lib/or-default";
import { Database } from "../services/database";
import { withSteamNames } from "../steam-names";
import { readRenownConfig } from "../store";

// GET /api/renown/honors: who holds each daily honour and region Warlord now
// (honors-store.ts). Public and the same for every visitor. It also settles a
// day that is over, so titles move on when nobody is on a game server.

const PUBLIC = {
	"Cache-Control": "public, max-age=30, stale-while-revalidate=60",
} as const;
const UNAVAILABLE = "Could not read the honours";

export function registerHonorsRoutes(app: Hono<AppEnv>): void {
	app.get(
		HONORS_PATH,
		route(
			Effect.fn("GET /api/renown/honors")(function* (c) {
				const now = new Date(yield* Clock.currentTimeMillis);
				const config = yield* readRenownConfig.pipe(orUnavailable(UNAVAILABLE));
				const rules = effectiveTunables(config).honors;
				const database = yield* Database;
				const named = yield* database
					.run((db) => settleHonorsSometimes(db, rules, now))
					.pipe(
						softly(
							"Renown could not name the daily honours",
							(): StoredHonorDay[] => []
						)
					);
				for (const day of named) {
					yield* Effect.logInfo(honorDayLine(day));
				}
				const answer = yield* database
					.run((db) => readHonors(db, rules, now))
					.pipe(orUnavailable(UNAVAILABLE));
				// A run row names its merc "Steam 123456" (steam-names.ts).
				const holders = yield* withSteamNames(answer.holders);
				return c.json({ ...answer, holders }, 200, PUBLIC);
			})
		)
	);
}
