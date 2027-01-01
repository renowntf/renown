import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { BARS_NOT_READY, BARS_RETRY_AFTER, barsReady } from "../bars-ready";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireSession,
	route,
} from "../http";
import { payOwedSeasonClaims } from "../season-pass-owed";
import {
	claimSeasonPassReward,
	readSeasonPassState,
} from "../season-pass-store";
import { Database } from "../services/database";
import { requireSteamId } from "../steam-required";
import { findSteamIdForUser, readRenownConfig } from "../store";
import { requireOwnSite } from "./queue";

// The season pass (see season-pass-store.ts and game-data season-pass.ts).
// Both answers are the whole pass state the site parses
// (apps/web/src/components/season-pass-view.ts).
//
//   GET  /api/renown/season-pass         the signed-in merc's pass; pays
//                                        claims still owed from past seasons
//   POST /api/renown/season-pass/claim   { rewardId }: claims one reward
//
// Claim answers: 200 claimed (or claimed before), 400 no such reward this
// season, 403 a premium reward (closed while nobody can have Renown Plus,
// whatever the season's premiumColumn shows), 409 level too low, no room in
// the pocket for a Contract Reroll, or no Steam account, 503 while the bar
// wallets are held for the bars migration (bars-ready.ts). Signed out: 401.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const UNAVAILABLE = "The season pass is not available right now";
const SITE_ONLY = "The season pass takes claims from Renown only";

const claimSchema = z.object({ rewardId: z.string().min(1).max(200) });

export function registerSeasonPassRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/season-pass",
		route(
			Effect.fn("GET /api/renown/season-pass")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c, PRIVATE);
				const steamId = (yield* findSteamIdForUser(session.user.id)) ?? null;
				const config = yield* readRenownConfig;
				const now = new Date(yield* Clock.currentTimeMillis);
				// What fails here is still owed: the next visit tries again.
				if (steamId && barsReady()) {
					yield* database
						.run((db) => payOwedSeasonClaims(db, steamId, config, now))
						.pipe(
							Effect.tapError(() =>
								Effect.logWarning(
									"Renown could not pay a season pass claim of a past season"
								)
							),
							Effect.orElseSucceed(() => undefined)
						);
				}
				const state = yield* database
					.run((db) => readSeasonPassState(db, steamId, config, now))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(state, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/season-pass/claim",
		route(
			Effect.fn("POST /api/renown/season-pass/claim")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, SITE_ONLY);
				const session = yield* requireSession(c, PRIVATE);
				const { rewardId } = yield* decode(
					claimSchema,
					yield* jsonBody(c),
					400,
					"No such reward this season"
				);
				const steamId = yield* requireSteamId(
					session.user.id,
					"season-pass",
					PRIVATE
				);
				// The bars migration has not passed yet (bars-ready.ts).
				if (!barsReady()) {
					return yield* refuse(503, BARS_NOT_READY, {
						...PRIVATE,
						...BARS_RETRY_AFTER,
					});
				}
				const config = yield* readRenownConfig;
				const now = new Date(yield* Clock.currentTimeMillis);
				const refusal = yield* database
					.run((db) =>
						claimSeasonPassReward(db, steamId, config, rewardId, now)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				if (refusal) {
					return yield* refuse(refusal.status, refusal.error, PRIVATE);
				}
				const state = yield* database
					.run((db) => readSeasonPassState(db, steamId, config, now))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(state, 200, PRIVATE);
			})
		)
	);
}
