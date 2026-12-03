import { effectiveTunables } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { tallyCommunityPunch } from "../community-goals-store";
import {
	plantSquadBanner,
	punchDailyDuty,
	readDailyDuty,
} from "../daily-duty-store";
import {
	type AppContext,
	type AppEnv,
	orUnavailable,
	refuse,
	requireSession,
	route,
} from "../http";
import { Database } from "../services/database";
import { findSteamIdForUser, readRenownConfig } from "../store";
import { requireOwnSite } from "./queue";

// Daily duty: the Mann Co. punch card (see daily-duty-store.ts and game-data
// daily-duty.ts). Both answers are the whole card, DailyDuty.
//
//   GET  /api/renown/daily-duty   the signed-in merc's card
//   POST /api/renown/daily-duty   punches in for today; a second punch the
//                                 same day answers the card unchanged
//   POST /api/renown/daily-duty/banner  plants a Squad Banner for the merc's
//                                 next mission (409 with none, or one up)
//
// Clearing a wave on any Renown server also punches the day (game-server.ts).
// The rewards are paid to the merc's Steam account, so the card needs Steam.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const UNAVAILABLE = "Daily duty is not available right now";
const SITE_ONLY = "Daily duty takes requests from Renown only";

/** The signed-in merc's Steam id; rewards are paid to it in game. */
const requireSteamMerc = Effect.fnUntraced(function* (c: AppContext) {
	const session = yield* requireSession(c, PRIVATE);
	const steamId = yield* findSteamIdForUser(session.user.id);
	if (!steamId) {
		return yield* refuse(409, "Sign in with Steam to report for duty", PRIVATE);
	}
	return steamId;
});

export function registerDailyDutyRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/daily-duty",
		route(
			Effect.fn("GET /api/renown/daily-duty")(function* (c) {
				const database = yield* Database;
				const steamId = yield* requireSteamMerc(c);
				const now = new Date(yield* Clock.currentTimeMillis);
				const values = effectiveTunables(yield* readRenownConfig);
				const duty = yield* database
					.run((db) => readDailyDuty(db, steamId, now, values))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(duty, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/daily-duty",
		route(
			Effect.fn("POST /api/renown/daily-duty")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, SITE_ONLY);
				const steamId = yield* requireSteamMerc(c);
				const now = new Date(yield* Clock.currentTimeMillis);
				const values = effectiveTunables(yield* readRenownConfig);
				const duty = yield* database
					.run(async (db) => {
						const punch = await punchDailyDuty(
							db,
							steamId,
							"site",
							now,
							values
						);
						// A new punch also hits the community goals. Losing it never
						// costs the merc the punch.
						if (punch) {
							await tallyCommunityPunch(db, steamId, now).catch(
								() => undefined
							);
						}
						return readDailyDuty(db, steamId, now, values);
					})
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(duty, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/daily-duty/banner",
		route(
			Effect.fn("POST /api/renown/daily-duty/banner")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, SITE_ONLY);
				const steamId = yield* requireSteamMerc(c);
				const now = new Date(yield* Clock.currentTimeMillis);
				const refusal = yield* database
					.run((db) => plantSquadBanner(db, steamId, now))
					.pipe(orUnavailable(UNAVAILABLE));
				if (refusal) {
					return yield* refuse(refusal.status, refusal.error, PRIVATE);
				}
				const values = effectiveTunables(yield* readRenownConfig);
				const duty = yield* database
					.run((db) => readDailyDuty(db, steamId, now, values))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(duty, 200, PRIVATE);
			})
		)
	);
}
