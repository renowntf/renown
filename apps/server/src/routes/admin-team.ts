import { confirmActions } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { requireArea } from "../admin-access";
import { changeModRole, readTeam, resetSecondStep } from "../admin-team-store";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	route,
} from "../http";
import { requireConfirmation } from "../second-step-guard";
import { tellSecondStep } from "../second-step-news";
import { Database } from "../services/database";
import { requireOwnSite } from "./queue";

// The staff team (admin-team-store.ts). Admin only: a mod gets 403 on both.
//
//   GET  /api/renown/admin/team                 every admin and mod, and the
//        role changes, newest first.
//   POST /api/renown/admin/team/:userId/role    { role: "mod" | null }
//        grants mod or takes it back, and logs who changed whom. Never on
//        an admin or on the admin's own account.
//   POST /api/renown/admin/team/:userId/second-step/reset    { reason }
//        for a lost device: takes away the account's two-step sign-in and
//        signs it out everywhere. Never on the admin's own account.
//
// Both writes ask for the second step every time (second-step-guard.ts).

const PRIVATE = { "Cache-Control": "private, no-store" } as const;

const userIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const roleSchema = z.object({ role: z.enum(["mod"]).nullable() });

const resetSchema = z.object({
	reason: z.string().trim().min(3).max(200),
});

const RESET_REFUSALS = {
	missing: [404, "No such account"],
	nothing: [409, "This account has no two-step sign-in to reset"],
	self: [409, "Another admin has to reset yours"],
} as const;

const REFUSALS = {
	admin: [409, "An admin's role cannot be changed here"],
	missing: [404, "No such account"],
	self: [409, "You cannot change your own role"],
	unchanged: [409, "The account already has that role"],
} as const;

export function registerAdminTeamRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/admin/team",
		route(
			Effect.fn("GET /api/renown/admin/team")(function* (c) {
				yield* requireArea(c, "team");
				const database = yield* Database;
				const team = yield* database
					.run((db) => readTeam(db))
					.pipe(orUnavailable("Could not read the team"));
				return c.json(team, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/admin/team/:userId/role",
		route(
			Effect.fn("POST /api/renown/admin/team/:userId/role")(function* (c) {
				const admin = yield* requireArea(c, "team");
				yield* requireOwnSite(c, "Roles change from Renown only");
				yield* requireJson(c, "Send the role as JSON");
				const userId = yield* decode(
					userIdSchema,
					c.req.param("userId"),
					400,
					"Invalid account id"
				);
				const { role } = yield* decode(
					roleSchema,
					yield* jsonBody(c),
					400,
					"The role is mod or null"
				);
				yield* requireConfirmation(c, confirmActions.role(userId));
				const database = yield* Database;
				const now = yield* Clock.currentTimeMillis;
				const change = yield* database
					.run((db) => changeModRole(db, admin, userId, role, new Date(now)))
					.pipe(orUnavailable("Could not change the role"));
				if (!change.ok) {
					const [status, message] = REFUSALS[change.reason];
					return yield* refuse(status, message, PRIVATE);
				}
				return c.json({ entry: change.entry }, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/admin/team/:userId/second-step/reset",
		route(
			Effect.fn("POST /api/renown/admin/team/:userId/second-step/reset")(
				function* (c) {
					const admin = yield* requireArea(c, "team");
					yield* requireOwnSite(c, "Resets come from Renown only");
					yield* requireJson(c, "Send the reason as JSON");
					const userId = yield* decode(
						userIdSchema,
						c.req.param("userId"),
						400,
						"Invalid account id"
					);
					const { reason } = yield* decode(
						resetSchema,
						yield* jsonBody(c),
						400,
						"Say why, in 3 to 200 letters"
					);
					yield* requireConfirmation(c, confirmActions.reset(userId));
					const database = yield* Database;
					const now = new Date(yield* Clock.currentTimeMillis);
					const reset = yield* database
						.run((db) => resetSecondStep(db, admin, userId, reason, now))
						.pipe(orUnavailable("Could not reset two-step sign-in"));
					if (!reset.ok) {
						const [status, message] = RESET_REFUSALS[reset.reason];
						return yield* refuse(status, message, PRIVATE);
					}
					yield* tellSecondStep({ kind: "reset", userId }, now);
					return c.json({ entry: reset.entry }, 200, PRIVATE);
				}
			)
		)
	);
}
