import { REVIEW_SHOWS } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { requireArea } from "../admin-access";
import {
	answerSubmission,
	readSubmissionQueue,
} from "../creators/submission-store";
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

// The staff side of Workshop items (creators/submission-store.ts):
//
//   GET  /api/renown/admin/creators              the queue: `show` waiting
//        (oldest first) or answered (newest first), `limit` up to 200,
//        `after` the `next` of the page before
//   POST /api/renown/admin/creators/:id/answer   { accept, reason }: once,
//        with a reason when it is declined. Puts no map on a server.

const PRIVATE = { "Cache-Control": "private, no-store" } as const;
const UNAVAILABLE = "Workshop items are not available right now";

const querySchema = z.object({
	after: z.string().transform(listCursorOf).optional(),
	limit: z.coerce.number().int().min(1).max(200).default(50),
	show: z.enum(REVIEW_SHOWS).default("waiting"),
});

const idSchema = z.string().regex(/^[0-9]{6,20}-[0-9]{1,6}$/);

const REFUSALS = {
	answered: [409, "This item already has an answer"],
	missing: [404, "No such item"],
	own: [409, "Another staff member has to answer yours"],
} as const;

export function registerCreatorAdminRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/admin/creators",
		route(
			Effect.fn("GET /api/renown/admin/creators")(function* (c) {
				const staff = yield* requireArea(c, "creators");
				const ask = yield* decode(
					querySchema,
					c.req.query(),
					400,
					"Invalid query"
				);
				const database = yield* Database;
				const queue = yield* database
					.run((db) => readSubmissionQueue(db, staff, ask))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(queue, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/admin/creators/:id/answer",
		route(
			Effect.fn("POST /api/renown/admin/creators/:id/answer")(function* (c) {
				const staff = yield* requireArea(c, "creators");
				yield* requireOwnSite(c, "Answers come from Renown only");
				yield* requireJson(c, "Send the answer as JSON");
				const id = yield* decode(
					idSchema,
					c.req.param("id"),
					404,
					"No such item"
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
					.run((db) => answerSubmission(db, staff, id, answer, now))
					.pipe(orUnavailable(UNAVAILABLE));
				if (!answered.ok) {
					const [status, message] = REFUSALS[answered.reason];
					return yield* refuse(status, message, PRIVATE);
				}
				return c.json({ submission: answered.submission }, 200, PRIVATE);
			})
		)
	);
}
