import { type GauntletBoardAnswer, getPlaylistState } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import {
	ensureGauntletBoardIndex,
	readGauntletBoard,
} from "../gauntlet-board-store";
import { type AppEnv, orUnavailable, route } from "../http";
import { TtlCache } from "../run-stats";
import { Database } from "../services/database";
import { readRenownConfig } from "../store";

// The Gauntlet board on Records: GET /api/renown/gauntlet/board, the deepest
// runs of today's Gauntlet day and of all time (gauntlet-board-store.ts).
// The same for every visitor, so it is kept in memory for 30 seconds.

const TTL_MS = 30_000;
const PUBLIC = {
	"Cache-Control": "public, max-age=30, stale-while-revalidate=60",
} as const;
const boardCache = new TtlCache<GauntletBoardAnswer>(TTL_MS, 2);

export function registerGauntletRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/gauntlet/board",
		route(
			Effect.fn("GET /api/renown/gauntlet/board")(function* (c) {
				const database = yield* Database;
				const now = yield* Clock.currentTimeMillis;
				const config = yield* readRenownConfig.pipe(
					orUnavailable("Could not read the Gauntlet board")
				);
				const day = getPlaylistState("gauntlet", new Date(now), config).current;
				const kept = boardCache.get(day.key, now);
				if (kept) {
					return c.json(kept, 200, PUBLIC);
				}
				const answer = yield* database
					.run(async (db) => {
						await ensureGauntletBoardIndex(db);
						return readGauntletBoard(db, day.key, new Date(day.startsAt));
					})
					.pipe(orUnavailable("Could not read the Gauntlet board"));
				boardCache.set(day.key, answer, now);
				return c.json(answer, 200, PUBLIC);
			})
		)
	);
}
