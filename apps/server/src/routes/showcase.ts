import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { achievementContractRules } from "../achievement-store";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	requireJson,
	requireSession,
	route,
} from "../http";
import { Database } from "../services/database";
import { readOwnShowcase, readShowcase, saveShowcase } from "../showcase-store";
import { findSteamIdForUserDb, findUserOfSteamId } from "../steam-account";
import { readRenownConfig } from "../store";
import { requireOwnSite } from "./queue";

// The profile showcase: up to six earned items a merc features on their
// profile. Saving keeps only items the merc owns; reading drops items they
// no longer own. Your own answer also lists `choices`, every item you can
// feature, for the site's picker. See showcase-store.ts.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const PUBLIC = {
	"Cache-Control": "public, max-age=15, stale-while-revalidate=60",
};
const UNAVAILABLE = "The showcase is not available right now";

const steamIdSchema = z.string().regex(/^[0-9]{17}$/);
const showcaseBodySchema = z
	.object({ slots: z.array(z.string().max(80)).max(12) })
	.strict();

/**
 * The Steam ID linked to an account, or null for an account without one. A
 * failed read is a 503 and never "no Steam": a save would drop every item
 * earned in game.
 */
const linkedSteamId = Effect.fnUntraced(function* (userId: string) {
	const database = yield* Database;
	const steamId = yield* database
		.run((db) => findSteamIdForUserDb(db, userId))
		.pipe(orUnavailable(UNAVAILABLE));
	return steamId ?? null;
});

export function registerShowcaseRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/showcase",
		route(
			Effect.fn("GET /api/renown/showcase")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c, PRIVATE);
				const steamId = yield* linkedSteamId(session.user.id);
				const config = yield* readRenownConfig;
				const now = yield* Clock.currentTimeMillis;
				const own = yield* database
					.run((db) =>
						readOwnShowcase(
							db,
							{ steamId, userId: session.user.id },
							achievementContractRules(config),
							config,
							now
						)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ ...own, steamId }, 200, PRIVATE);
			})
		)
	);

	app.put(
		"/api/renown/showcase",
		route(
			Effect.fn("PUT /api/renown/showcase")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(
					c,
					"The showcase takes requests from Renown only"
				);
				const session = yield* requireSession(c, PRIVATE);
				yield* requireJson(c, "The showcase must be JSON");
				const { slots } = yield* decode(
					showcaseBodySchema,
					yield* jsonBody(c),
					400,
					"Invalid showcase"
				);
				const steamId = yield* linkedSteamId(session.user.id);
				const config = yield* readRenownConfig;
				const now = yield* Clock.currentTimeMillis;
				const saved = yield* database
					.run((db) =>
						saveShowcase(
							db,
							{ steamId, userId: session.user.id },
							slots,
							achievementContractRules(config),
							config,
							now
						)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ ...saved, steamId }, 200, PRIVATE);
			})
		)
	);

	app.get(
		"/api/renown/showcase/player/:steamId",
		route(
			Effect.fn("GET /api/renown/showcase/player/:steamId")(function* (c) {
				const database = yield* Database;
				const steamId = yield* decode(
					steamIdSchema,
					c.req.param("steamId"),
					400,
					"Invalid Steam ID"
				);
				const config = yield* readRenownConfig;
				const now = yield* Clock.currentTimeMillis;
				const slots = yield* database
					.run(async (db) => {
						const userId = await findUserOfSteamId(db, steamId);
						return userId
							? readShowcase(
									db,
									{ steamId, userId },
									achievementContractRules(config),
									config,
									now
								)
							: [];
					})
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ slots, steamId }, 200, PUBLIC);
			})
		)
	);
}
