import {
	HISTORY_KINDS,
	HISTORY_WAYS,
	type HistoryFilter,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { historyCursor, readAccountHistory } from "../account-history/read";
import { contractTitles } from "../account-history/sources";
import { requireArea } from "../admin-access";
import {
	type AppContext,
	type AppEnv,
	decode,
	orUnavailable,
	refuse,
	requireSession,
	route,
} from "../http";
import { Database } from "../services/database";
import { findSteamIdForUser } from "../steam-account";
import { readRenownConfig } from "../store";

// A merc's account history (#210): XP, Australium bars, items and tokens in
// one list (account-history/read.ts).
//
//   GET /api/renown/account/history                 the merc's own.
//   GET /api/renown/admin/players/:steamId/history  staff who may open the
//       Players page: any merc's.
//
// Both take `kind`, `way` and `before` (the `next` of the page before). It
// is private: nobody else can read one, and no answer is cached.

export const ACCOUNT_HISTORY_PATH = "/api/renown/account/history";
export const ADMIN_HISTORY_PATH = "/api/renown/admin/players/:steamId/history";

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const STEAM_ID = /^\d{17}$/;

const querySchema = z.object({
	before: z.string().max(330).optional(),
	kind: z.enum(HISTORY_KINDS).optional(),
	way: z.enum(HISTORY_WAYS).optional(),
});

const readPage = Effect.fnUntraced(function* (c: AppContext, steamId: string) {
	const { before, kind, way } = yield* decode(
		querySchema,
		c.req.query(),
		400,
		"No such filter"
	);
	const cursor = before ? historyCursor(before) : null;
	if (before && !cursor) {
		return yield* refuse(400, "No such page", PRIVATE);
	}
	const filter: HistoryFilter = { kind: kind ?? null, way: way ?? null };
	const titles = contractTitles(yield* readRenownConfig);
	const database = yield* Database;
	return yield* database
		.run((db) => readAccountHistory(db, steamId, filter, cursor, titles))
		.pipe(orUnavailable("The account history is not available right now"));
});

export function registerAccountHistoryRoutes(app: Hono<AppEnv>): void {
	app.get(
		ACCOUNT_HISTORY_PATH,
		route(
			Effect.fn("GET /api/renown/account/history")(function* (c) {
				const session = yield* requireSession(c, PRIVATE);
				const steamId = yield* findSteamIdForUser(session.user.id);
				if (!steamId) {
					return yield* refuse(
						409,
						"Connect Steam to see your history",
						PRIVATE
					);
				}
				return c.json(yield* readPage(c, steamId), 200, PRIVATE);
			})
		)
	);

	app.get(
		ADMIN_HISTORY_PATH,
		route(
			Effect.fn("GET /api/renown/admin/players/:steamId/history")(
				function* (c) {
					yield* requireArea(c, "players");
					const steamId = c.req.param("steamId") ?? "";
					if (!STEAM_ID.test(steamId)) {
						return yield* refuse(404, "No such player", PRIVATE);
					}
					return c.json(yield* readPage(c, steamId), 200, PRIVATE);
				}
			)
		)
	);
}
