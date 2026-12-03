import { env } from "@renown/env/server";
import { DEFAULT_PROFILE } from "@renown/game-data";
import { Effect } from "effect";
import type { Hono } from "hono";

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
import { mayPlay } from "../play-gate";
import { queueJoinSchema } from "../schemas";
import { Queue, type QueuePlayer } from "../services/queue";
import { findSteamIdForUser } from "../store";

const PRIVATE = { "Cache-Control": "private, no-store" } as const;
const UNAVAILABLE = "The queue is not available right now";

/**
 * A 403 answer for a request another site made a player's browser send. The
 * session cookie travels with such a request, and even a look at the ticket
 * keeps it alive and runs matchmaking. A browser names the page behind a
 * request in `Origin`, or says in `Sec-Fetch-Site` that it came from another
 * site (an image tag, for one).
 */
export const requireOwnSite = Effect.fnUntraced(function* (
	c: AppContext,
	message = "The queue takes requests from Renown only"
) {
	const origin = c.req.header("origin");
	// The portal's origin, or this API's own host when a page of it asks.
	const own =
		origin === new URL(env.CORS_ORIGIN).origin ||
		(origin !== undefined &&
			URL.canParse(origin) &&
			new URL(origin).host === c.req.header("host"));
	const foreign = origin
		? !own
		: c.req.header("sec-fetch-site") === "cross-site";
	if (foreign) {
		return yield* refuse(403, message, PRIVATE);
	}
});

/**
 * The signed-in player behind a queue request. Game servers know players by
 * Steam ID, so an account without one cannot hold a slot.
 */
const requirePlayer = Effect.fnUntraced(function* (c: AppContext) {
	yield* requireOwnSite(c);
	const session = yield* requireSession(c, PRIVATE);
	// Before the servers open, an account is on the list and cannot queue.
	if (!mayPlay(session)) {
		return yield* refuse(403, "Renown is not open yet", PRIVATE);
	}
	const steamId = yield* findSteamIdForUser(session.user.id);
	if (!steamId) {
		return yield* refuse(409, "Sign in with Steam to queue", PRIVATE);
	}
	return {
		displayName: session.user.name || DEFAULT_PROFILE.displayName,
		steamId,
		userId: session.user.id,
	} satisfies QueuePlayer;
});

/** The lobby every visitor sees and the queue a signed-in player waits in. */
export function registerQueueRoutes(app: Hono<AppEnv>): void {
	// How busy each playlist is. It ignores the session on purpose, so it is
	// safe to cache.
	app.get(
		"/api/renown/lobby",
		route(
			Effect.fn("GET /api/renown/lobby")(function* (c) {
				const queue = yield* Queue;
				return c.json(
					yield* queue.lobby.pipe(orUnavailable(UNAVAILABLE)),
					200,
					{
						"Cache-Control": "public, max-age=5, stale-while-revalidate=10",
					}
				);
			})
		)
	);

	// The player's ticket. Asking keeps the ticket alive and runs one
	// matchmaking pass, so the browser asks every few seconds while it waits.
	app.get(
		"/api/renown/queue",
		route(
			Effect.fn("GET /api/renown/queue")(function* (c) {
				const queue = yield* Queue;
				const player = yield* requirePlayer(c);
				return c.json(
					yield* queue.status(player.steamId).pipe(orUnavailable(UNAVAILABLE)),
					200,
					PRIVATE
				);
			})
		)
	);

	app.post(
		"/api/renown/queue",
		route(
			Effect.fn("POST /api/renown/queue")(function* (c) {
				const queue = yield* Queue;
				const player = yield* requirePlayer(c);
				yield* requireJson(c, "Queue request must be JSON");
				const request = yield* decode(
					queueJoinSchema,
					yield* jsonBody(c),
					400,
					"Unknown playlist"
				);
				return c.json(
					yield* queue
						.join(player, request.playlistId, request.joinInProgress)
						.pipe(orUnavailable(UNAVAILABLE)),
					200,
					PRIVATE
				);
			})
		)
	);

	app.post(
		"/api/renown/queue/leave",
		route(
			Effect.fn("POST /api/renown/queue/leave")(function* (c) {
				const queue = yield* Queue;
				const player = yield* requirePlayer(c);
				// A JSON request cannot be sent from another site without the
				// browser asking this API first, so no other site can take a
				// player out of the queue.
				yield* requireJson(c, "Queue request must be JSON");
				return c.json(
					yield* queue.leave(player.steamId).pipe(orUnavailable(UNAVAILABLE)),
					200,
					PRIVATE
				);
			})
		)
	);
}
