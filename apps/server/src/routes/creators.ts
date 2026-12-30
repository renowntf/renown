import {
	parseSubmissionInput,
	SUBMISSION_WAIT_DAYS,
	SUBMISSIONS_WAITING_MAX,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import type { Applicant } from "../applications/application-store";
import { createRateWindow } from "../chat/chat-rate";
import { readCreator, readCreators } from "../creators/creator-pages";
import {
	readOwnSubmissions,
	sendSubmission,
} from "../creators/submission-store";
import {
	type AppContext,
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	requireSession,
	route,
} from "../http";
import { Database } from "../services/database";
import { steamAvatar } from "../steam-friends";
import { requireSteamId } from "../steam-required";
import { requireOwnSite } from "./queue";

// Workshop creators (renown.tf/creators):
//
//   GET  /api/renown/creators               everybody with a map, a mission
//        or an accepted item in Renown, with how many of each
//   GET  /api/renown/creators/:steamId      one of them, with all of it;
//        `creator` is null for a merc with nothing
//   GET  /api/renown/creators/submissions   the signed-in merc's own items
//   POST /api/renown/creators/submissions   { link, missions? }: sends one.
//        Steam says whose item it is, and what it is called.

const PRIVATE = { "Cache-Control": "private, no-store" } as const;
const PUBLIC = {
	"Cache-Control": "public, max-age=15, stale-while-revalidate=60",
} as const;
const UNAVAILABLE = "Creators are not available right now";

const steamIdSchema = z.string().regex(/^[0-9]{17}$/);

/** Items sent per merc: each one asks Steam. */
const submitRate = createRateWindow([{ lines: 10, windowMs: 600_000 }]);

/** Forgets every count (tests). */
export function forgetSubmitRate(): void {
	submitRate.forget();
}

const REFUSALS = {
	accepted: [409, "This item is on your creator page already"],
	catalog: [409, "This map is in Renown already"],
	down: [503, "Steam does not answer right now. Try again in a minute."],
	item: [400, "Steam shows no public TF2 Workshop item at this address"],
	many: [
		409,
		`${SUBMISSIONS_WAITING_MAX} of your items wait for an answer. Send more after that.`,
	],
	owner: [409, "Only the Steam account that published an item can send it"],
	pending: [409, "This item waits for an answer already"],
	waiting: [
		409,
		`A declined item can be sent again after ${SUBMISSION_WAIT_DAYS} days`,
	],
} as const;

/** The signed-in merc, with the Steam account items go by. */
const creatorOf = Effect.fnUntraced(function* (c: AppContext) {
	const session = yield* requireSession(c, PRIVATE);
	const steamId = yield* requireSteamId(session.user.id, "creators", PRIVATE, {
		steam64: true,
	});
	return {
		image: steamAvatar(session.user.image),
		name: session.user.name,
		steamId,
		userId: session.user.id,
	} satisfies Applicant;
});

export function registerCreatorRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/creators",
		route(
			Effect.fn("GET /api/renown/creators")(function* (c) {
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const answer = yield* database
					.run((db) => readCreators(db, now))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(answer, 200, PUBLIC);
			})
		)
	);

	app.get(
		"/api/renown/creators/submissions",
		route(
			Effect.fn("GET /api/renown/creators/submissions")(function* (c) {
				const merc = yield* creatorOf(c);
				const database = yield* Database;
				const answer = yield* database
					.run((db) => readOwnSubmissions(db, merc.steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(answer, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/creators/submissions",
		route(
			Effect.fn("POST /api/renown/creators/submissions")(function* (c) {
				yield* requireOwnSite(c, "Items come from Renown only");
				yield* requireJson(c, "Send the item as JSON");
				const merc = yield* creatorOf(c);
				const input = parseSubmissionInput(yield* jsonBody(c));
				if (!input) {
					return yield* refuse(
						400,
						"Paste the address of your item on the Steam Workshop",
						PRIVATE
					);
				}
				const nowMs = yield* Clock.currentTimeMillis;
				const wait = submitRate.waitSeconds(merc.steamId, nowMs);
				if (wait > 0) {
					return yield* refuse(
						429,
						`Slow down. You can send again in ${wait} s.`,
						{ ...PRIVATE, "Retry-After": String(wait) }
					);
				}
				submitRate.note(merc.steamId, nowMs);
				const database = yield* Database;
				const sent = yield* database
					.run((db) => sendSubmission(db, merc, input, new Date(nowMs)))
					.pipe(orUnavailable(UNAVAILABLE));
				if (!sent.ok) {
					const [status, message] = REFUSALS[sent.reason];
					return yield* refuse(status, message, PRIVATE);
				}
				return c.json(sent.answer, 201, PRIVATE);
			})
		)
	);

	app.get(
		"/api/renown/creators/:steamId",
		route(
			Effect.fn("GET /api/renown/creators/:steamId")(function* (c) {
				const steamId = yield* decode(
					steamIdSchema,
					c.req.param("steamId"),
					400,
					"steamId must be a 64-bit Steam ID"
				);
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const answer = yield* database
					.run((db) => readCreator(db, steamId, now))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(answer, 200, PUBLIC);
			})
		)
	);
}
