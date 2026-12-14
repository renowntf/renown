import {
	isTimerCategory,
	isTimerTrack,
	TIMER_ALL_TIME,
	type TimerCategory,
	type TimerTrack,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { type AppEnv, decode, orUnavailable, route } from "../http";
import { Database } from "../services/database";
import { readWaveRecordsKept } from "../timer-wave-records";

// Wave records (timer-wave-records.ts): the fastest each wave of a board was
// cleared in, for the board page and the run report. Public data, the same
// for every visitor.

const PUBLIC = {
	"Cache-Control": "public, max-age=15, stale-while-revalidate=60",
} as const;

const waveQuerySchema = z
	.object({
		category: z
			.custom<TimerCategory>(isTimerCategory)
			.optional()
			.default("any"),
		missionId: z.string().regex(/^[a-z0-9_-]{1,64}$/),
		/** "all" or a season id, as on the boards. */
		period: z
			.string()
			.regex(/^[a-z0-9][a-z0-9_-]{0,63}$/)
			.optional()
			.default(TIMER_ALL_TIME),
		track: z.custom<TimerTrack>(isTimerTrack),
	})
	.strict();

const QUERY_KEYS = ["category", "missionId", "period", "track"] as const;

export function registerTimerWaveRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/timer/wave-records",
		route(
			Effect.fn("GET /api/renown/timer/wave-records")(function* (c) {
				const database = yield* Database;
				const asked: Record<string, string> = {};
				for (const key of QUERY_KEYS) {
					const value = c.req.query(key);
					if (value !== undefined && value !== "") {
						asked[key] = value;
					}
				}
				const query = yield* decode(
					waveQuerySchema,
					asked,
					400,
					"Invalid wave records"
				);
				const answer = yield* database
					.run((db) => readWaveRecordsKept(db, query))
					.pipe(orUnavailable("Timed runs are not available right now"));
				return c.json(answer, 200, PUBLIC);
			})
		)
	);
}
