import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireGameServer,
	requireJson,
	route,
} from "../http";
import {
	type LoadoutClassId,
	serverLoadoutReportSchema,
	type WornItem,
} from "../loadout-schema";
import { mergeClassLoadouts } from "../loadout-store";

/** The path the TF2 plugin posts a merc's worn items to. */
export const SERVER_LOADOUT_PATH = "/api/renown/server-loadout";

/**
 * The game server's report of what a merc wears: the weapons and wearables
 * of the class being played, read when their inventory is applied. It
 * replaces that one class with source "game"; Steam is never called here.
 */
export function registerGameServerLoadoutRoutes(app: Hono<AppEnv>): void {
	app.post(
		SERVER_LOADOUT_PATH,
		route(
			Effect.fn(`POST ${SERVER_LOADOUT_PATH}`)(function* (c) {
				const gameServers = yield* requireGameServer(
					c,
					"Loadout endpoint is not configured"
				);
				yield* requireJson(c, "Loadout report must be JSON");
				const report = yield* decode(
					serverLoadoutReportSchema,
					yield* jsonBody(c),
					400,
					"Invalid loadout report"
				);
				if (!gameServers.isKnown(report.serverId)) {
					return yield* refuse(403, "Unknown sync server");
				}
				const classes: Partial<Record<LoadoutClassId, readonly WornItem[]>> =
					{};
				classes[report.classId] = report.items;
				const seenAt = new Date(yield* Clock.currentTimeMillis);
				yield* mergeClassLoadouts(report.steamId, classes, "game", seenAt).pipe(
					orUnavailable("Could not store loadout report")
				);
				return c.json({ accepted: true }, 202);
			})
		)
	);
}
