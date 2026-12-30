import { Clock, Effect } from "effect";
import type { Hono } from "hono";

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
import {
	pickChoicesRequestSchema,
	pickRoundIdSchema,
	pickRoundRequestSchema,
	takePickRequestSchema,
} from "../pick-schema";
import {
	openPickRound,
	readOpenPick,
	readPickRound,
	recordRoundChoices,
	takePick,
} from "../run-picks-store";
import { Database } from "../services/database";
import { requireSteamId } from "../steam-required";
import { refuseWorkshopReport } from "../workshop-run-guard";

// Gauntlet perk picks in the MOTD window (game-data gauntlet-picks.ts and
// run-picks.ts, store in run-picks-store.ts).
//   GET  /api/renown/pick                                the merc's open pick
//   POST /api/renown/pick                                { pickId, offerId }
//   POST /api/renown/server-picks                        game server: open a round
//   GET  /api/renown/server-picks/:pickRoundId           game server: the choices
//   POST /api/renown/server-picks/:pickRoundId/choices   game server: picks taken in game

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const NO_STORE = { "Cache-Control": "no-store" } as const;
const UNAVAILABLE = "Perk picks are not available right now";

/** The signed-in merc's Steam id, or a 401 answer. */
const requireMerc = Effect.fnUntraced(function* (c: AppContext) {
	const session = yield* requireSession(c, PRIVATE);
	return yield* requireSteamId(session.user.id, "picks", PRIVATE);
});

/** The round id in the path, or a 404. */
const requireRoundId = Effect.fnUntraced(function* (c: AppContext) {
	const parsed = pickRoundIdSchema.safeParse(c.req.param("pickRoundId"));
	if (!parsed.success) {
		return yield* refuse(404, "No such pick round", NO_STORE);
	}
	return parsed.data;
});

export function registerRunPickRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/pick",
		route(
			Effect.fn("GET /api/renown/pick")(function* (c) {
				const database = yield* Database;
				const steamId = yield* requireMerc(c);
				const now = yield* Clock.currentTimeMillis;
				const pick = yield* database
					.run((db) => readOpenPick(db, steamId, now))
					.pipe(orUnavailable(UNAVAILABLE));
				if (!pick) {
					return yield* refuse(404, "No pick is open", PRIVATE);
				}
				return c.json(pick, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/pick",
		route(
			Effect.fn("POST /api/renown/pick")(function* (c) {
				const database = yield* Database;
				const steamId = yield* requireMerc(c);
				yield* requireJson(c, "A pick must be JSON");
				const body = yield* decode(
					takePickRequestSchema,
					yield* jsonBody(c),
					400,
					"Invalid pick"
				);
				const now = yield* Clock.currentTimeMillis;
				const result = yield* database
					.run((db) => takePick(db, steamId, body.pickId, body.offerId, now))
					.pipe(orUnavailable(UNAVAILABLE));
				switch (result.kind) {
					case "taken":
						return c.json(result.pick, 200, PRIVATE);
					case "closed":
						return yield* refuse(
							409,
							"That pick has closed or is already taken",
							PRIVATE
						);
					case "not-theirs":
						return yield* refuse(400, "That pick is not yours", PRIVATE);
					default:
						return yield* refuse(400, "Not one of your offers", PRIVATE);
				}
			})
		)
	);

	app.post(
		"/api/renown/server-picks",
		route(
			Effect.fn("POST /api/renown/server-picks")(function* (c) {
				const database = yield* Database;
				const gameServers = yield* requireGameServer(
					c,
					"Pick endpoint is not configured"
				);
				yield* requireJson(c, "Pick round must be JSON");
				const request = yield* decode(
					pickRoundRequestSchema,
					yield* jsonBody(c),
					400,
					"Invalid pick round"
				);
				if (!gameServers.isKnown(request.serverId)) {
					return yield* refuse(400, "Invalid pick round");
				}
				yield* refuseWorkshopReport(
					request.serverId,
					null,
					UNAVAILABLE
				);
				const now = yield* Clock.currentTimeMillis;
				const round = yield* database
					.run((db) => openPickRound(db, request, now))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(round, 201, NO_STORE);
			})
		)
	);

	app.get(
		"/api/renown/server-picks/:pickRoundId",
		route(
			Effect.fn("GET /api/renown/server-picks/:pickRoundId")(function* (c) {
				const database = yield* Database;
				yield* requireGameServer(c, "Pick endpoint is not configured");
				const roundId = yield* requireRoundId(c);
				const round = yield* database
					.run((db) => readPickRound(db, roundId))
					.pipe(orUnavailable(UNAVAILABLE));
				if (!round) {
					return yield* refuse(404, "No such pick round", NO_STORE);
				}
				return c.json(round, 200, NO_STORE);
			})
		)
	);

	app.post(
		"/api/renown/server-picks/:pickRoundId/choices",
		route(
			Effect.fn("POST /api/renown/server-picks/:pickRoundId/choices")(
				function* (c) {
					const database = yield* Database;
					yield* requireGameServer(c, "Pick endpoint is not configured");
					const roundId = yield* requireRoundId(c);
					yield* requireJson(c, "Pick choices must be JSON");
					const body = yield* decode(
						pickChoicesRequestSchema,
						yield* jsonBody(c),
						400,
						"Invalid pick choices"
					);
					const now = yield* Clock.currentTimeMillis;
					const round = yield* database
						.run((db) => recordRoundChoices(db, roundId, body.choices, now))
						.pipe(orUnavailable(UNAVAILABLE));
					if (!round) {
						return yield* refuse(404, "No such pick round", NO_STORE);
					}
					return c.json(round, 200, NO_STORE);
				}
			)
		)
	);
}
