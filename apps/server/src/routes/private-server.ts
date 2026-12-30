import {
	effectiveTunables,
	PRIVATE_SERVER_ALLOW_MAX,
	type PrivateServerAnswer,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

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
import { passUntil } from "../pass-store";
import { mayPlay, serversClosed } from "../play-gate";
import { privateServerAnswer } from "../private-server-answer";
import {
	changePrivateList,
	closePrivateServer,
	openPrivateServer,
} from "../private-server-store";
import { BootstrapCache } from "../services/bootstrap-cache";
import { Database } from "../services/database";
import { Queue } from "../services/queue";
import { requireSteamId } from "../steam-required";
import { readRenownConfig } from "../store";
import { requireOwnSite } from "./queue";

// Private servers of the Renown Pass (private-server-store.ts), for the
// signed-in merc and their own server only. Every answer is what /private
// shows: { pass, server, invited }.
//
//   GET  /api/renown/private-server
//   POST /api/renown/private-server/open    {} takes an idle, empty public
//        server. A holder who has one gets that one again.
//   POST /api/renown/private-server/list    { add?, remove? } SteamID64s.
//   POST /api/renown/private-server/close   {} at once when nobody is on,
//        else after the run in progress. Works without a Pass too.
//
// Opening and the list need a Renown Pass (pass-store.ts): 403 without one.

const PRIVATE = { "Cache-Control": "private, no-store" } as const;
const OWN_SITE = "Private servers are run from Renown only";
const NO_ACCESS = "Private servers did not answer. Try again.";

const steamIds = z
	.array(z.string().regex(/^[0-9]{17}$/))
	.max(PRIVATE_SERVER_ALLOW_MAX)
	.default([]);
const listSchema = z.object({ add: steamIds, remove: steamIds });

const OPEN_REFUSALS = {
	closing:
		"Your last private server is still finishing its run. Open a new one when it is over.",
	none: "No server is free right now. Try again in a few minutes.",
} as const;

const LIST_REFUSALS = {
	busy: "The list changed at the same moment. Try again.",
	closing: "This server is closing, so its list stays as it is.",
	full: `A private server lists ${PRIVATE_SERVER_ALLOW_MAX} mercs at most.`,
	none: "You have no private server open.",
} as const;

/** The signed-in merc, with Steam, and whether they may play. */
const requireMerc = Effect.fnUntraced(function* (c: AppContext) {
	yield* requireOwnSite(c, OWN_SITE);
	const session = yield* requireSession(c, PRIVATE);
	const steamId = yield* requireSteamId(
		session.user.id,
		"private-server",
		PRIVATE,
		{ steam64: true }
	);
	return { plays: mayPlay(session), steamId };
});

/** The merc of a change: a JSON request, and a Pass in force. */
const requireHolder = Effect.fnUntraced(function* (c: AppContext) {
	const merc = yield* requireMerc(c);
	yield* requireJson(c, "Send the change as JSON");
	const now = new Date(yield* Clock.currentTimeMillis);
	const until = yield* (yield* Database)
		.run((db) => passUntil(db, merc.steamId, now))
		.pipe(orUnavailable(NO_ACCESS));
	if (!until) {
		return yield* refuse(403, "You have no Renown Pass.", PRIVATE);
	}
	return merc;
});

const answer = Effect.fnUntraced(function* (merc: {
	plays: boolean;
	steamId: string;
}) {
	const now = new Date(yield* Clock.currentTimeMillis);
	return (yield* (yield* Database)
		.run((db) => privateServerAnswer(db, merc.steamId, merc.plays, now))
		.pipe(orUnavailable(NO_ACCESS))) satisfies PrivateServerAnswer;
});

export function registerPrivateServerRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/private-server",
		route(
			Effect.fn("GET /api/renown/private-server")(function* (c) {
				return c.json(yield* answer(yield* requireMerc(c)), 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/private-server/open",
		route(
			Effect.fn("POST /api/renown/private-server/open")(function* (c) {
				const merc = yield* requireHolder(c);
				if (!merc.plays) {
					return yield* serversClosed(PRIVATE);
				}
				const database = yield* Database;
				const { keepPublic } = effectiveTunables(
					yield* readRenownConfig
				).privateServers;
				const now = new Date(yield* Clock.currentTimeMillis);
				// In the queue's turn: it never seats a party on the server
				// while it is being taken.
				const opened = yield* (yield* Queue)
					.alone(
						database.run((db) =>
							openPrivateServer(db, merc.steamId, keepPublic, now)
						)
					)
					.pipe(orUnavailable(NO_ACCESS));
				if (!opened.ok) {
					return yield* refuse(409, OPEN_REFUSALS[opened.reason], PRIVATE);
				}
				// The live server list leaves it out.
				yield* (yield* BootstrapCache).invalidate;
				return c.json(yield* answer(merc), 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/private-server/list",
		route(
			Effect.fn("POST /api/renown/private-server/list")(function* (c) {
				const merc = yield* requireHolder(c);
				const change = yield* decode(
					listSchema,
					yield* jsonBody(c),
					400,
					"Name mercs by their 17-digit Steam ID"
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				const changed = yield* (yield* Database)
					.run((db) => changePrivateList(db, merc.steamId, change, now))
					.pipe(orUnavailable(NO_ACCESS));
				if (!changed.ok) {
					return yield* refuse(409, LIST_REFUSALS[changed.reason], PRIVATE);
				}
				return c.json(yield* answer(merc), 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/private-server/close",
		route(
			Effect.fn("POST /api/renown/private-server/close")(function* (c) {
				const merc = yield* requireMerc(c);
				yield* requireJson(c, "Send the change as JSON");
				const now = new Date(yield* Clock.currentTimeMillis);
				yield* (yield* Database)
					.run((db) => closePrivateServer(db, merc.steamId, now))
					.pipe(orUnavailable(NO_ACCESS));
				yield* (yield* BootstrapCache).invalidate;
				return c.json(yield* answer(merc), 200, PRIVATE);
			})
		)
	);
}
