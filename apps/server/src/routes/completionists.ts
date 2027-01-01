import {
	COMPLETIONISTS_PATH,
	type CompletionistsAnswer,
	getPlaylistStates,
	roundStarts,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { readCompletionists } from "../completionists-store";
import { type AppEnv, orUnavailable, route } from "../http";
import { TtlCache } from "../run-stats";
import { Database } from "../services/database";
import { withSteamNames } from "../steam-names";
import { readRenownConfig } from "../store";

// The Completionists board on Records: GET /api/renown/stats/completionists,
// the mercs who cleared the most of the missions in rotation now
// (completionists-store.ts). Public and the same for every visitor, so it is
// kept in memory for 30 seconds, per schedule.

const TTL_MS = 30_000;
const PUBLIC = {
	"Cache-Control": "public, max-age=30, stale-while-revalidate=60",
} as const;
const UNAVAILABLE = "Could not read the Completionists board";
const keep = () => new TtlCache<CompletionistsAnswer>(TTL_MS, 4);
let boardCache = keep();

/** Forgets the kept board (tests). */
export function forgetCompletionists(): void {
	boardCache = keep();
}

export function registerCompletionistsRoutes(app: Hono<AppEnv>): void {
	app.get(
		COMPLETIONISTS_PATH,
		route(
			Effect.fn("GET /api/renown/stats/completionists")(function* (c) {
				const now = yield* Clock.currentTimeMillis;
				const config = yield* readRenownConfig.pipe(orUnavailable(UNAVAILABLE));
				// Every playlist's current missions, as the party's Only
				// uncompleted reads them (services/party-reads.ts).
				const states = getPlaylistStates(new Date(now), config);
				const entries = states.flatMap((state) => state.current.entries);
				const starts = roundStarts(states);
				const key = entries
					.map((entry) => `${entry.id}@${starts.get(entry.id) ?? ""}`)
					.join();
				const kept = boardCache.get(key, now);
				if (kept) {
					return c.json(kept, 200, PUBLIC);
				}
				const database = yield* Database;
				const board = yield* database
					.run((db) => readCompletionists(db, entries, starts, new Date(now)))
					.pipe(orUnavailable(UNAVAILABLE));
				// A run row names its merc "Steam 123456" (steam-names.ts).
				const answer: CompletionistsAnswer = {
					...board,
					rows: yield* withSteamNames(board.rows),
				};
				boardCache.set(key, answer, now);
				return c.json(answer, 200, PUBLIC);
			})
		)
	);
}
