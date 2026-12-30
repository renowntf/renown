import { isLevelBoardScope } from "@renown/game-data";
import { Effect } from "effect";
import type { Hono } from "hono";
import type { z } from "zod";

import { type AppEnv, decode, refuse, route } from "../http";
import {
	isLevelBoardTarget,
	readLevelBoardEntries,
} from "../level-boards-store";
import { boardMercs, boardView } from "../region-store";
import { leaderboardQuerySchema } from "../schemas";
import { sharedRead } from "../shared-read";
import { readLeaderboardEntries } from "../store";
import { PUBLIC_BRIEF } from "./portal-headers";

type LeaderboardQuery = z.infer<typeof leaderboardQuerySchema>;

/**
 * One board's entries. Any board, any scope: with a filter only one country's
 * or one region's mercs (region-store.ts). Every entry carries `country`.
 * Requests for the same board at the same moment share the read.
 */
const readBoardEntries = sharedRead((query: LeaderboardQuery) =>
	Effect.gen(function* () {
		const only = yield* boardMercs(query);
		if (isLevelBoardScope(query.scope)) {
			// Class levels, weapon levels and their sums (level-boards-store.ts).
			const target = { classId: query.class, weaponId: query.weapon };
			return yield* boardView(
				yield* readLevelBoardEntries(query.scope, target, only),
				query
			);
		}
		const filter: Record<string, string> = {};
		if (query.map) {
			filter.mapId = query.map;
		}
		if (query.mode) {
			filter.mode = query.mode;
		}
		return yield* boardView(
			yield* readLeaderboardEntries(query.scope, filter, undefined, { only }),
			query
		);
	})
);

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
				if (query.scope === "map" && !query.map) {
					return yield* refuse(400, "A map board needs a map");
				}
				if (isLevelBoardScope(query.scope)) {
					const target = { classId: query.class, weaponId: query.weapon };
					if (!isLevelBoardTarget(query.scope, target)) {
						return yield* refuse(400, "Invalid leaderboard query");
					}
					return c.json(
						{
							...(query.class ? { class: query.class } : {}),
							entries: yield* readBoardEntries(query),
							...(query.region ? { region: query.region } : {}),
							scope: query.scope,
							...(query.weapon ? { weapon: query.weapon } : {}),
						},
						200,
						PUBLIC_BRIEF
					);
				}
				return c.json(
					{
						...(query.country ? { country: query.country } : {}),
						entries: yield* readBoardEntries(query),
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
