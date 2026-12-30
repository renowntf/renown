import {
	effectiveTunables,
	PLAYER_MISSION_ID,
	renderPlayerMissionServerPopfile,
	SERVERS_CLOSED,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { takeRatePlaces } from "../chat/chat-rate";
import {
	type AppContext,
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireGameServer,
	requireJson,
	requireSession,
	route,
} from "../http";
import { mayPlay, serversClosed } from "../play-gate";
import { missionStartRate } from "../player-mission-rate";
import { sharedPlayerMission } from "../player-mission-store";
import { shortIdSchema } from "../schema-fields";
import { BootstrapCache } from "../services/bootstrap-cache";
import { Database } from "../services/database";
import { Queue } from "../services/queue";
import { requireSteamId } from "../steam-required";
import { readRenownConfig } from "../store";
import { workshopPlayAnswer } from "../workshop-run-answer";
import { openRunOf, startWorkshopRun } from "../workshop-run-start";
import {
	endWorkshopRun,
	noteWorkshopFetch,
	openWorkshopRun,
	stopWorkshopRun,
	WORKSHOP_GONE,
} from "../workshop-run-store";
import { requireOwnSite } from "./queue";

// A shared workshop mission on a Renown server (#360). For the signed-in
// merc, each answering what the page shows (workshop-run-answer.ts):
//
//   GET    /api/renown/player-missions/:id/play
//   POST   /api/renown/player-missions/:id/play   {} takes a server for the
//          merc's party, whose leader they are. Again: the same run.
//   DELETE /api/renown/player-missions/:id/play   its leader stops the run.
//
// And for the game server that holds the order:
//
//   GET    /api/renown/server-workshop-mission?serverId=&order=
//          the mission's file, written here from the shared copy. 410 is
//          final: the order is over, or the mission is not shared any more.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const NO_STORE = { "Cache-Control": "no-store" } as const;
const UNAVAILABLE = "The Mission workshop is not available right now";
const NOT_FOUND = "There is no such mission";

const idSchema = z.string().regex(PLAYER_MISSION_ID);
const startSchema = z.object({}).strict();
const fetchSchema = z
	.object({ order: idSchema, serverId: shortIdSchema })
	.strict();

const missionId = (c: AppContext) =>
	decode(idSchema, c.req.param("id"), 404, NOT_FOUND);

/** The signed-in merc, with Steam, and whether they may play. */
const requireMerc = Effect.fnUntraced(function* (c: AppContext) {
	yield* requireOwnSite(c, "Missions are started from Renown only");
	const session = yield* requireSession(c, PRIVATE);
	const steamId = yield* requireSteamId(session.user.id, "party", PRIVATE, {
		steam64: true,
	});
	return { plays: mayPlay(session), steamId, userId: session.user.id };
});

/** How many servers stay public, as for a Pass holder's private server. */
const keepPublicNow = Effect.gen(function* () {
	return effectiveTunables(yield* readRenownConfig).privateServers.keepPublic;
});

const answer = Effect.fnUntraced(function* (
	merc: { plays: boolean; steamId: string },
	id: string
) {
	const now = new Date(yield* Clock.currentTimeMillis);
	const keepPublic = yield* keepPublicNow;
	const closed = merc.plays ? null : SERVERS_CLOSED;
	return yield* (yield* Database)
		.run((db) =>
			workshopPlayAnswer(db, { ...merc, closed }, id, keepPublic, now)
		)
		.pipe(orUnavailable(UNAVAILABLE));
});

function registerPartyRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/player-missions/:id/play",
		route(
			Effect.fn("GET /api/renown/player-missions/:id/play")(function* (c) {
				const id = yield* missionId(c);
				return c.json(yield* answer(yield* requireMerc(c), id), 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/player-missions/:id/play",
		route(
			Effect.fn("POST /api/renown/player-missions/:id/play")(function* (c) {
				const id = yield* missionId(c);
				const merc = yield* requireMerc(c);
				yield* requireJson(c, "The start must be JSON");
				yield* decode(startSchema, yield* jsonBody(c), 400, "Invalid start");
				if (!merc.plays) {
					return yield* serversClosed(PRIVATE);
				}
				const at = yield* Clock.currentTimeMillis;
				const place = takeRatePlaces(
					[{ key: merc.userId, window: missionStartRate }],
					at
				);
				if ("waitSeconds" in place) {
					return yield* refuse(
						429,
						`Slow down. You can start again in ${place.waitSeconds} s.`,
						{ ...PRIVATE, "Retry-After": String(place.waitSeconds) }
					);
				}
				const database = yield* Database;
				const keepPublic = yield* keepPublicNow;
				const now = new Date(at);
				// In the queue's turn: it never seats a party on the server while
				// it is being taken.
				const started = yield* (yield* Queue)
					.alone(
						database.run(async (db) => {
							const shared = await sharedPlayerMission(db, id);
							return shared &&
								renderPlayerMissionServerPopfile(shared.mission, id)
								? startWorkshopRun(
										db,
										merc.steamId,
										{ id, map: shared.mission.map },
										keepPublic,
										now
									)
								: null;
						})
					)
					.pipe(orUnavailable(UNAVAILABLE));
				if (!started) {
					return yield* refuse(404, NOT_FOUND, PRIVATE);
				}
				if (!started.ok) {
					return yield* refuse(409, started.why, PRIVATE);
				}
				// The live server list leaves it out.
				yield* (yield* BootstrapCache).invalidate;
				return c.json(yield* answer(merc, id), 200, PRIVATE);
			})
		)
	);

	app.delete(
		"/api/renown/player-missions/:id/play",
		route(
			Effect.fn("DELETE /api/renown/player-missions/:id/play")(function* (c) {
				const id = yield* missionId(c);
				const merc = yield* requireMerc(c);
				const now = new Date(yield* Clock.currentTimeMillis);
				const stopped = yield* (yield* Database)
					.run(async (db) => {
						const run = await openRunOf(db, [merc.steamId], now);
						if (!run || run.missionId !== id) {
							return true;
						}
						if (run.mercs[0] !== merc.steamId) {
							return false;
						}
						await stopWorkshopRun(db, run, now);
						return true;
					})
					.pipe(orUnavailable(UNAVAILABLE));
				if (!stopped) {
					return yield* refuse(
						403,
						"Only the merc who started it can stop it.",
						PRIVATE
					);
				}
				yield* (yield* BootstrapCache).invalidate;
				return c.json(yield* answer(merc, id), 200, PRIVATE);
			})
		)
	);
}

export function registerPlayerMissionPlayRoutes(app: Hono<AppEnv>): void {
	registerPartyRoutes(app);

	app.get(
		"/api/renown/server-workshop-mission",
		route(
			Effect.fn("GET /api/renown/server-workshop-mission")(function* (c) {
				const gameServers = yield* requireGameServer(
					c,
					"Workshop missions are not configured"
				);
				const { order, serverId } = yield* decode(
					fetchSchema,
					c.req.query(),
					400,
					"Invalid workshop order"
				);
				if (!gameServers.isKnown(serverId)) {
					return yield* refuse(403, "Unknown server");
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				const file = yield* (yield* Database)
					.run(async (db) => {
						const run = await openWorkshopRun(db, serverId, order);
						if (!run) {
							return null;
						}
						const shared = await sharedPlayerMission(db, run.missionId);
						const text =
							shared?.mission.map === run.map
								? renderPlayerMissionServerPopfile(
										shared.mission,
										run.missionId
									)
								: null;
						if (text === null) {
							await endWorkshopRun(db, run, WORKSHOP_GONE, now);
							return null;
						}
						await noteWorkshopFetch(db, run, now);
						return text;
					})
					.pipe(orUnavailable(UNAVAILABLE));
				if (file === null) {
					return yield* refuse(410, "The order is over", NO_STORE);
				}
				return c.body(file, 200, {
					...NO_STORE,
					"Content-Type": "text/plain; charset=utf-8",
					"X-Content-Type-Options": "nosniff",
				});
			})
		)
	);
}
