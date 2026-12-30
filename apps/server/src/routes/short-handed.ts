import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { requireAdmin } from "../admin-access";
import { readLeavers } from "../conduct-store";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireGameServer,
	requireJson,
	route,
} from "../http";
import { Database } from "../services/database";
import { forgiveLeave, recordLeave } from "../short-handed-store";
import { refuseWorkshopReport } from "../workshop-run-guard";

const NO_STORE = { "Cache-Control": "no-store" } as const;

const leaverSchema = z
	.object({
		// "back": the merc came back to the run they left; the rest are why
		// the seat opened.
		reason: z.enum(["left", "afk", "crash", "back"]),
		runId: z.string().regex(/^[a-z0-9_-]{1,64}$/),
		serverId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		steamId: z.string().regex(/^[0-9]{17}$/),
	})
	.strict();

/**
 * Short-handed runs (game-data short-handed.ts): a game server reports a merc
 * who left a run mid-way, and admins see who leaves runs.
 */
export function registerShortHandedRoutes(app: Hono<AppEnv>): void {
	// Sent once a merc's reconnect grace ran out, or when AFK detection moved
	// them to spectator. The same run counts once per merc, and a crash not
	// at all. Sent again with "back" when the merc rejoins that run.
	app.post(
		"/api/renown/server-leaver",
		route(
			Effect.fn("POST /api/renown/server-leaver")(function* (c) {
				const database = yield* Database;
				const gameServers = yield* requireGameServer(
					c,
					"Leaver endpoint is not configured"
				);
				yield* requireJson(c, "Leaver report must be JSON");
				const report = yield* decode(
					leaverSchema,
					yield* jsonBody(c),
					400,
					"Invalid leaver report"
				);
				if (!gameServers.isKnown(report.serverId)) {
					return yield* refuse(403, "Unknown sync server");
				}
				yield* refuseWorkshopReport(
					report.serverId,
					null,
					"Could not record the leaver"
				);
				const now = yield* Clock.currentTimeMillis;
				const { reason, ...run } = report;
				const { counted, forgiven, leaver } = yield* database
					.run(async (db) =>
						reason === "back"
							? { counted: false, ...(await forgiveLeave(db, run, now)) }
							: {
									forgiven: false,
									...(await recordLeave(db, { ...run, reason }, now)),
								}
					)
					.pipe(orUnavailable("Could not record the leaver"));
				return c.json(
					{
						cooldownUntil: leaver.cooldownUntil?.toISOString() ?? null,
						counted,
						forgiven,
						runsLeft: leaver.runsLeft,
					},
					200,
					NO_STORE
				);
			})
		)
	);

	// Admin view only: runsLeft is never public.
	app.get(
		"/api/renown/admin/leavers",
		route(
			Effect.fn("GET /api/renown/admin/leavers")(function* (c) {
				const database = yield* Database;
				yield* requireAdmin(c);
				const now = yield* Clock.currentTimeMillis;
				const leavers = yield* database
					.run((db) => readLeavers(db, now))
					.pipe(orUnavailable("Could not read leavers"));
				return c.json({ leavers }, 200, NO_STORE);
			})
		)
	);
}
