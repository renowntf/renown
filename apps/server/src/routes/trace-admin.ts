import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";
import { requireArea } from "../admin-access";
import { type AppEnv, decode, orUnavailable, route } from "../http";
import { Database } from "../services/database";
import { classifyQuery } from "../trace/trace-model";
import { searchTrace } from "../trace/trace-store";

// The staff search of the trace store (trace/trace-store.ts), for the
// control room's Trace section.
//
//   GET /api/renown/admin/trace   admin: the events behind an id, newest
//       first. `q` is a Steam id (any form), a report id (R-...), an error id
//       (E-...), a match id (map-start time) or a request id; a report or an error
//       brings the requests and the match it names. Without `q`, the newest
//       events. Filters: kind and level (comma lists), serverId, days (1-30).

const PRIVATE = { "Cache-Control": "private, no-store" } as const;
const DAY_MS = 24 * 60 * 60_000;

const kindSchema = z.enum(["api", "game", "report", "sm-log", "web"]);
const levelSchema = z.enum(["error", "info", "warn"]);

const searchSchema = z.object({
	days: z.coerce.number().int().min(1).max(30).default(7),
	kind: z
		.string()
		.max(60)
		.optional()
		.transform((value) => (value ? value.split(",") : undefined))
		.pipe(z.array(kindSchema).optional()),
	level: z
		.string()
		.max(60)
		.optional()
		.transform((value) => (value ? value.split(",") : undefined))
		.pipe(z.array(levelSchema).optional()),
	limit: z.coerce.number().int().min(1).max(500).default(200),
	q: z.string().trim().max(80).optional(),
	serverId: z
		.string()
		.regex(/^[A-Za-z0-9_-]{1,64}$/)
		.optional(),
});

export function registerTraceAdminRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/admin/trace",
		route(
			Effect.fn("GET /api/renown/admin/trace")(function* (c) {
				yield* requireArea(c, "moderation");
				const search = yield* decode(
					searchSchema,
					c.req.query(),
					400,
					"Invalid trace search"
				);
				const query = search.q ? classifyQuery(search.q) : null;
				if (search.q && !query) {
					return c.json(
						{
							error:
								"Search by Steam id, report id (R-...), error id (E-...), match id (map and start time, mvm_decoy-17...) or request id",
						},
						400,
						PRIVATE
					);
				}
				const now = yield* Clock.currentTimeMillis;
				const database = yield* Database;
				const events = yield* database
					.run((db) =>
						searchTrace(db, query, {
							from: new Date(now - search.days * DAY_MS),
							kinds: search.kind,
							levels: search.level,
							limit: search.limit,
							serverId: search.serverId,
							to: new Date(now + 60_000),
						})
					)
					.pipe(orUnavailable("The trace store is not available right now"));
				return c.json({ events, query }, 200, PRIVATE);
			})
		)
	);
}
