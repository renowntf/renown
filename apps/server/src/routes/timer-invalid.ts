import { TIMER_ALL_TIME, TIMER_MARK_REASON_MAX } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { requireArea } from "../admin-access";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	route,
} from "../http";
import { Database } from "../services/database";
import { markTimedRun, readInvalidRuns } from "../timer-invalid";
import { requireOwnSite } from "./queue";
import {
	categorySchema,
	missionIdSchema,
	periodSchema,
	queryOf,
	runIdSchema,
	trackSchema,
} from "./timer-schemas";

// Timed runs that do not count (../timer-invalid.ts).
//
//   GET  /api/renown/timer/invalid              everyone: the invalid runs of
//        one board, the newest first.
//   POST /api/renown/timer/runs/:runId/validity staff: marks a saved run
//        invalid, or valid again, with a reason for the log.

const PRIVATE = { "Cache-Control": "private, no-store" } as const;
const PUBLIC = {
	"Cache-Control": "public, max-age=15, stale-while-revalidate=60",
} as const;

const listQuerySchema = z
	.object({
		category: categorySchema.optional().default("any"),
		missionId: missionIdSchema,
		period: periodSchema.optional().default(TIMER_ALL_TIME),
		track: trackSchema,
	})
	.strict();

const markSchema = z
	.object({
		reason: z.string().trim().min(1).max(TIMER_MARK_REASON_MAX),
		valid: z.boolean(),
	})
	.strict();

export function registerTimerInvalidRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/timer/invalid",
		route(
			Effect.fn("GET /api/renown/timer/invalid")(function* (c) {
				const database = yield* Database;
				const board = yield* decode(
					listQuerySchema,
					queryOf(c, ["category", "missionId", "period", "track"]),
					400,
					"Invalid timer board"
				);
				const answer = yield* database
					.run((db) => readInvalidRuns(db, board))
					.pipe(orUnavailable("Timed runs are not available right now"));
				return c.json(answer, 200, PUBLIC);
			})
		)
	);

	app.post(
		"/api/renown/timer/runs/:runId/validity",
		route(
			Effect.fn("POST /api/renown/timer/runs/:runId/validity")(function* (c) {
				const database = yield* Database;
				const staff = yield* requireArea(c, "moderation");
				yield* requireOwnSite(c, "Staff changes come from Renown only");
				yield* requireJson(c, "A mark must be JSON");
				const runId = yield* decode(
					runIdSchema,
					c.req.param("runId"),
					404,
					"Timed run not found"
				);
				const change = yield* decode(
					markSchema,
					yield* jsonBody(c),
					400,
					`Write a reason of 1 to ${TIMER_MARK_REASON_MAX} characters`
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				const marked = yield* database
					.run((db) => markTimedRun(db, runId, change, staff, now))
					.pipe(orUnavailable("Could not mark the timed run"));
				if (!marked) {
					return yield* refuse(404, "Timed run not found", PRIVATE);
				}
				return c.json(marked, 200, PRIVATE);
			})
		)
	);
}
