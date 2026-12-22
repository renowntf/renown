import { areasOf } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { requireArea, requireStaff } from "../admin-access";
import { searchPlayers } from "../admin-players-store";
import { readOverview } from "../admin-team-store";
import { type AppEnv, decode, orUnavailable, route } from "../http";
import { Database } from "../services/database";

// The staff reads of the admin portal (renown.tf/admin). The role comes
// from the session on every request (admin-access.ts).
//
//   GET /api/renown/admin/me         staff: the role and the areas it opens.
//       Everyone else gets 403, and the site shows its not-found page.
//       `setUpBy` says when it shuts for an account without two-step sign-in.
//   GET /api/renown/admin/overview   staff: open chat reports, mutes in
//       force and the newest staff actions.
//   GET /api/renown/admin/players    staff: mercs by Steam ID or by name
//       (`q`, 2-64 characters).

const PRIVATE = { "Cache-Control": "private, no-store" } as const;

const searchSchema = z.object({
	q: z.string().trim().min(2).max(64),
});

export function registerAdminPortalRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/admin/me",
		route(
			Effect.fn("GET /api/renown/admin/me")(function* (c) {
				const { setUpBy, staff } = yield* requireStaff(c);
				return c.json(
					{
						...staff,
						areas: [...areasOf(staff.role)],
						...(setUpBy ? { setUpBy } : {}),
					},
					200,
					PRIVATE
				);
			})
		)
	);

	app.get(
		"/api/renown/admin/overview",
		route(
			Effect.fn("GET /api/renown/admin/overview")(function* (c) {
				yield* requireArea(c, "overview");
				const database = yield* Database;
				const now = yield* Clock.currentTimeMillis;
				const overview = yield* database
					.run((db) => readOverview(db, new Date(now)))
					.pipe(orUnavailable("Could not read the overview"));
				return c.json(overview, 200, PRIVATE);
			})
		)
	);

	app.get(
		"/api/renown/admin/players",
		route(
			Effect.fn("GET /api/renown/admin/players")(function* (c) {
				yield* requireArea(c, "players");
				const { q } = yield* decode(
					searchSchema,
					c.req.query(),
					400,
					"Search by Steam ID or by at least 2 letters of a name"
				);
				const database = yield* Database;
				const now = yield* Clock.currentTimeMillis;
				const players = yield* database
					.run((db) => searchPlayers(db, q, now))
					.pipe(orUnavailable("Could not search the players"));
				return c.json({ players }, 200, PRIVATE);
			})
		)
	);
}
