import { isModeRecordSpan, type ModeRecordsAnswer } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { type AppEnv, orUnavailable, refuse, route } from "../http";
import {
	ensureModeRecordsIndex,
	nameModeRecords,
	readModeRecords,
} from "../mode-records-store";
import { TtlCache } from "../run-stats";
import { Database } from "../services/database";

// Mode records on Records > Modes: GET /api/renown/mode-records, each mode's
// records (mode-records-store.ts), of all time or of the last seven days
// (?span=all|week, all by default). The same for every visitor, so it is
// kept in memory for 60 seconds.

const TTL_MS = 60_000;
const PUBLIC = {
	"Cache-Control": "public, max-age=60, stale-while-revalidate=120",
} as const;
const cache = new TtlCache<ModeRecordsAnswer>(TTL_MS, 4);

export function registerModeRecordsRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/mode-records",
		route(
			Effect.fn("GET /api/renown/mode-records")(function* (c) {
				const span = c.req.query("span") ?? "all";
				if (!isModeRecordSpan(span)) {
					return yield* refuse(400, "span must be all or week");
				}
				const now = yield* Clock.currentTimeMillis;
				const kept = cache.get(span, now);
				if (kept) {
					return c.json(kept, 200, PUBLIC);
				}
				const database = yield* Database;
				const records = yield* database
					.run(async (db) => {
						await ensureModeRecordsIndex(db);
						return readModeRecords(db, span, now);
					})
					.pipe(orUnavailable("Could not read the mode records"));
				const answer = yield* nameModeRecords(records);
				cache.set(span, answer, now);
				return c.json(answer, 200, PUBLIC);
			})
		)
	);
}
