import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import {
	type AppEnv,
	decode,
	orUnavailable,
	refuse,
	requireSession,
	route,
} from "../http";
import { Database } from "../services/database";
import { steamCopyForView, steamReadsOn } from "../steam-loadout-cache";
import { requireSteamId } from "../steam-required";
import {
	isKnownMerc,
	type LoadoutAnswer,
	loadoutAnswer,
	readLoadoutRecord,
} from "../tf-loadout-store";
import { withRenownSheens } from "../weapon-sheens-store";

// The merc's real TF2 loadout, for the Loadout screen (see
// tf-loadout-store.ts). The answer is a TfLoadout of game-data tf-loadout.ts
// with `source` ("steam", or "game" when a game server's report stands in
// for a private backpack), `seenInGame` (the classes a game server saw after
// the last Steam read, and when), `lastRun` (the last run's upgrades per
// class) and `asOf` (how old the newest read in it is). Views answer from the
// copy kept in Mongo; when Steam is asked is steam-loadout-cache.ts's business.
// `?refresh=1` on the merc's own loadout reads Steam again, at most once a
// minute and ten times a day.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const PUBLIC = {
	"Cache-Control": "public, max-age=60, stale-while-revalidate=300",
};
const UNAVAILABLE = "The TF2 loadout is not available right now";
const STEAM_DOWN = "Steam did not answer. Try again in a minute.";

const steamIdSchema = z.string().regex(/^[0-9]{17}$/);

/** The loadout a viewer is shown, reading Steam only when the rules say so. */
function viewLoadout(
	steamId: string,
	view: { own: boolean; refresh?: boolean; signIn?: string }
) {
	return Effect.gen(function* () {
		const database = yield* Database;
		const now = yield* Clock.currentTimeMillis;
		return yield* database
			.run(async (db): Promise<LoadoutAnswer | null> => {
				const record = await readLoadoutRecord(db, steamId);
				const { copy } = await steamCopyForView(db, steamId, record, {
					now,
					refresh: view.refresh,
					signIn: view.signIn,
				});
				return loadoutAnswer(
					{ ...record, steam: copy },
					{ now, own: view.own, steamOff: !steamReadsOn() }
				);
			})
			.pipe(orUnavailable(UNAVAILABLE));
	});
}

export function registerLoadoutRoutes(app: Hono<AppEnv>): void {
	// The signed-in merc's own loadout. A private backpack (or an API with no
	// Steam key) shows what a game server last saw them wear.
	app.get(
		"/api/renown/loadout/me",
		route(
			Effect.fn("GET /api/renown/loadout/me")(function* (c) {
				const session = yield* requireSession(c, PRIVATE);
				const steamId = yield* requireSteamId(
					session.user.id,
					"loadout",
					PRIVATE
				);
				// The sign-in this view belongs to: its first view may read an
				// old copy again.
				const signIn = (session as { session?: { id?: unknown } }).session?.id;
				const answer = yield* viewLoadout(steamId, {
					own: true,
					refresh: c.req.query("refresh") === "1",
					signIn: typeof signIn === "string" && signIn ? signIn : undefined,
				});
				if (!answer) {
					return yield* refuse(503, STEAM_DOWN, PRIVATE);
				}
				return c.json(answer, 200, PRIVATE);
			})
		)
	);

	// Any merc's loadout, as their Steam backpack shows it to everyone. A
	// private backpack (or an API with no Steam key, which cannot tell) shows
	// nothing: no game report, no upgrades. Refresh is the merc's own, on
	// /me: here it reads nothing.
	app.get(
		"/api/renown/loadout/player/:steamId",
		route(
			Effect.fn("GET /api/renown/loadout/player/:steamId")(function* (c) {
				const database = yield* Database;
				const steamId = yield* decode(
					steamIdSchema,
					c.req.param("steamId"),
					400,
					"Invalid Steam ID"
				);
				const known = yield* database
					.run((db) => isKnownMerc(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				if (!known) {
					return yield* refuse(404, "No Renown merc has that Steam ID", PUBLIC);
				}
				const answer = yield* viewLoadout(steamId, { own: false });
				if (!answer) {
					return yield* refuse(503, STEAM_DOWN, {
						"Cache-Control": "no-store",
					});
				}
				// With the Renown sheens the merc wears, for the site's 3D mercs.
				const dressed = yield* database
					.run((db) => withRenownSheens(db, steamId, answer))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(dressed, 200, PUBLIC);
			})
		)
	);
}
