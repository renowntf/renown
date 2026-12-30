import {
	APPLICATION_ROLES,
	parseApplicationLimits,
	REVIEW_SHOWS,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { requireAdmin, requireArea } from "../admin-access";
import {
	answerApplication,
	readApplicationLimits,
	readApplicationQueue,
	saveApplicationLimits,
} from "../applications/application-store";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	route,
} from "../http";
import { listCursorOf } from "../lib/list-cursor";
import { REVIEW_ANSWER_HELP, reviewAnswerSchema } from "../review-answer";
import { Database } from "../services/database";
import { requireOwnSite } from "./queue";

// The staff side of applications (applications/application-store.ts):
//
//   GET  /api/renown/admin/applications              the queue: `show` waiting
//        (oldest first) or answered (newest first), `limit` up to 200,
//        `after` the `next` of the page before
//   POST /api/renown/admin/applications/:id/answer   { accept, reason }: once,
//        with a reason when it is declined. A moderator application needs the
//        team area, so only an admin answers it. Gives no role.
//   GET  /api/renown/admin/applications/limits       what each role asks for
//   POST /api/renown/admin/applications/limits       { role, limits }: admin
//        only

const PRIVATE = { "Cache-Control": "private, no-store" } as const;
const UNAVAILABLE = "Applications are not available right now";

const querySchema = z.object({
	after: z.string().transform(listCursorOf).optional(),
	limit: z.coerce.number().int().min(1).max(200).default(50),
	show: z.enum(REVIEW_SHOWS).default("waiting"),
});

const idSchema = z.string().regex(/^[0-9]{17}-[0-9]{1,6}$/);

const limitsSchema = z.object({
	limits: z.unknown().transform((value, context) => {
		const limits = parseApplicationLimits(value);
		if (!limits) {
			context.addIssue({ code: "custom", message: "Invalid limits" });
			return z.NEVER;
		}
		return limits;
	}),
	role: z.enum(APPLICATION_ROLES),
});

const REFUSALS = {
	answered: [409, "This application already has an answer"],
	missing: [404, "No such application"],
	own: [409, "Another staff member has to answer yours"],
	role: [403, "Only an admin answers a moderator application"],
} as const;

export function registerApplicationAdminRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/admin/applications",
		route(
			Effect.fn("GET /api/renown/admin/applications")(function* (c) {
				const staff = yield* requireArea(c, "applications");
				const ask = yield* decode(
					querySchema,
					c.req.query(),
					400,
					"Invalid query"
				);
				const database = yield* Database;
				const queue = yield* database
					.run((db) => readApplicationQueue(db, staff, ask))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(queue, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/admin/applications/:id/answer",
		route(
			Effect.fn("POST /api/renown/admin/applications/:id/answer")(
				function* (c) {
					const staff = yield* requireArea(c, "applications");
					yield* requireOwnSite(c, "Answers come from Renown only");
					yield* requireJson(c, "Send the answer as JSON");
					const id = yield* decode(
						idSchema,
						c.req.param("id"),
						404,
						"No such application"
					);
					const answer = yield* decode(
						reviewAnswerSchema,
						yield* jsonBody(c),
						400,
						REVIEW_ANSWER_HELP
					);
					const database = yield* Database;
					const now = new Date(yield* Clock.currentTimeMillis);
					const answered = yield* database
						.run((db) => answerApplication(db, staff, id, answer, now))
						.pipe(orUnavailable(UNAVAILABLE));
					if (!answered.ok) {
						const [status, message] = REFUSALS[answered.reason];
						return yield* refuse(status, message, PRIVATE);
					}
					return c.json({ application: answered.application }, 200, PRIVATE);
				}
			)
		)
	);

	app.get(
		"/api/renown/admin/applications/limits",
		route(
			Effect.fn("GET /api/renown/admin/applications/limits")(function* (c) {
				yield* requireArea(c, "applications");
				const database = yield* Database;
				const limits = yield* database
					.run((db) => readApplicationLimits(db))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(limits, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/admin/applications/limits",
		route(
			Effect.fn("POST /api/renown/admin/applications/limits")(function* (c) {
				const admin = yield* requireAdmin(c);
				yield* requireOwnSite(c, "Limits change from Renown only");
				yield* requireJson(c, "Send the limits as JSON");
				const { limits, role } = yield* decode(
					limitsSchema,
					yield* jsonBody(c),
					400,
					"A limit is not a whole number in its range"
				);
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const saved = yield* database
					.run((db) => saveApplicationLimits(db, admin, role, limits, now))
					.pipe(orUnavailable("Could not save the limits"));
				return c.json(saved, 200, PRIVATE);
			})
		)
	);
}
