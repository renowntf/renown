import { cleanTauntBarChoice, TAUNT_BAR_SLOTS } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireSession,
	route,
} from "../http";
import { Database } from "../services/database";
import { requireSteamId } from "../steam-required";
import { readVictoryTaunts, saveTauntBar } from "../taunt-store";
import { requireOwnSite } from "./queue";

// Where a merc put their taunts, and the taunts a squad plays on the end
// screen (taunt-store.ts). GET /api/renown/cosmetics/me answers the bar.
//
//   PUT /api/renown/cosmetics/taunts   { off, slots, victory? }
//   GET /api/renown/cosmetics/victory?ids=a,b  { taunts: { [steamId]: tauntId } }
//
// A merc who chose no victory taunt, or no longer has the one they chose, is
// not in the victory answer: they play their class's own.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const PUBLIC = {
	"Cache-Control": "public, max-age=15, stale-while-revalidate=60",
};
const UNAVAILABLE = "The Locker is not available right now";
const STEAM_ID = /^\d{17}$/;
/** The most mercs one victory request answers: a whole Big Squad and more. */
const MERCS_MAX = 50;

const tauntId = z.string().max(60);
const barSchema = z.object({
	off: z.array(tauntId).max(100),
	slots: z.array(tauntId.nullable()).max(TAUNT_BAR_SLOTS),
	victory: tauntId.optional(),
});

export function registerCosmeticsTauntRoutes(app: Hono<AppEnv>): void {
	app.put(
		"/api/renown/cosmetics/taunts",
		route(
			Effect.fn("PUT /api/renown/cosmetics/taunts")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, "The Locker takes changes from Renown only");
				const session = yield* requireSession(c, PRIVATE);
				const bar = cleanTauntBarChoice(
					yield* decode(barSchema, yield* jsonBody(c), 400, "Not a taunt bar")
				);
				if (!bar) {
					return yield* refuse(400, "Not a taunt bar", PRIVATE);
				}
				const steamId = yield* requireSteamId(
					session.user.id,
					"locker",
					PRIVATE
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				yield* database
					.run((db) => saveTauntBar(db, steamId, bar, now))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ tauntBar: bar }, 200, PRIVATE);
			})
		)
	);

	app.get(
		"/api/renown/cosmetics/victory",
		route(
			Effect.fn("GET /api/renown/cosmetics/victory")(function* (c) {
				const database = yield* Database;
				const ids = [
					...new Set(
						(c.req.query("ids") ?? "")
							.split(",")
							.map((id) => id.trim())
							.filter((id) => STEAM_ID.test(id))
					),
				].slice(0, MERCS_MAX);
				const taunts = yield* database
					.run((db) => readVictoryTaunts(db, ids))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ taunts }, 200, PUBLIC);
			})
		)
	);
}
