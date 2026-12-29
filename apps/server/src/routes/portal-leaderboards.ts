import { isLevelBoardScope } from "@renown/game-data";
import { Effect } from "effect";
import type { Hono } from "hono";

import { type AppEnv, decode, refuse, route } from "../http";
import {
	isLevelBoardTarget,
	readLevelBoardEntries,
} from "../level-boards-store";
import { boardMercs, boardView } from "../region-store";
import { leaderboardQuerySchema } from "../schemas";
import { readLeaderboardEntries } from "../store";
import { PUBLIC_BRIEF } from "./portal-headers";

/** Every public leaderboard: records, levels, class and weapon levels. */
export function registerLeaderboardRoute(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/leaderboards",
		route(
			Effect.fn("GET /api/renown/leaderboards")(function* (c) {
				// Only the level boards read class and weapon; the other
				// scopes ignore them as before.
				const levelScope = isLevelBoardScope(c.req.query("scope"));
				const query = yield* decode(
					leaderboardQuerySchema,
					{
						country: c.req.query("country") || undefined,
						map: c.req.query("map"),
						mode: c.req.query("mode"),
						region: c.req.query("region") || undefined,
						scope: c.req.query("scope"),
						...(levelScope
							? { class: c.req.query("class"), weapon: c.req.query("weapon") }
							: {}),
					},
					400,
					"Invalid leaderboard query"
				);
				// Any board, any scope: only one country's or one region's
				// mercs (region-store.ts). Every entry carries `country`.
				const only = yield* boardMercs(query);
				if (query.scope === "map" && !query.map) {
					return yield* refuse(400, "A map board needs a map");
				}
				if (isLevelBoardScope(query.scope)) {
					// Class levels, weapon levels and their sums
					// (level-boards-store.ts).
					const target = { classId: query.class, weaponId: query.weapon };
					if (!isLevelBoardTarget(query.scope, target)) {
						return yield* refuse(400, "Invalid leaderboard query");
					}
					return c.json(
						{
							...(query.class ? { class: query.class } : {}),
							entries: yield* boardView(
								yield* readLevelBoardEntries(query.scope, target, only),
								query
							),
							...(query.region ? { region: query.region } : {}),
							scope: query.scope,
							...(query.weapon ? { weapon: query.weapon } : {}),
						},
						200,
						PUBLIC_BRIEF
					);
				}
				const filter: Record<string, string> = {};
				if (query.map) {
					filter.mapId = query.map;
				}
				if (query.mode) {
					filter.mode = query.mode;
				}
				return c.json(
					{
						...(query.country ? { country: query.country } : {}),
						entries: yield* boardView(
							yield* readLeaderboardEntries(query.scope, filter, undefined, {
								only,
							}),
							query
						),
						...(query.region ? { region: query.region } : {}),
						scope: query.scope,
					},
					200,
					PUBLIC_BRIEF
				);
			})
		)
	);
}
