import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { requireAdmin } from "../admin-access";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	route,
} from "../http";
import { dropClaimOn } from "../private-server-store";
import {
	readServerAccess,
	serverAccessSchema,
	writeServerAccess,
} from "../server-access-store";
import { BootstrapCache } from "../services/bootstrap-cache";
import { Database } from "../services/database";
import { dropWorkshopRunOn } from "../workshop-run-store";

const SERVER_ID = /^[a-z0-9_-]{1,32}$/;

/**
 * A game server's access, set by an admin by hand:
 * GET and POST /api/renown/admin/servers/:serverId/access with
 * { private, allow: [SteamID64...] }. See server-access-store.ts. It wins
 * over a Pass holder's private server there and over a party's workshop run,
 * which end.
 */
export function registerServerAccessRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/admin/servers/:serverId/access",
		route(
			Effect.fn("GET /api/renown/admin/servers/:serverId/access")(
				function* (c) {
					yield* requireAdmin(c);
					const serverId = c.req.param("serverId") ?? "";
					if (!SERVER_ID.test(serverId)) {
						return yield* refuse(400, "Invalid server id");
					}
					const database = yield* Database;
					const access = yield* database
						.run((db) => readServerAccess(db, serverId))
						.pipe(orUnavailable("Could not read server access"));
					return c.json({ serverId, ...access });
				}
			)
		)
	);

	app.post(
		"/api/renown/admin/servers/:serverId/access",
		route(
			Effect.fn("POST /api/renown/admin/servers/:serverId/access")(
				function* (c) {
					yield* requireAdmin(c, "critical");
					const serverId = c.req.param("serverId") ?? "";
					if (!SERVER_ID.test(serverId)) {
						return yield* refuse(400, "Invalid server id");
					}
					yield* requireJson(c, "Server access payload must be JSON");
					const access = yield* decode(
						serverAccessSchema,
						yield* jsonBody(c),
						400,
						"Invalid server access"
					);
					const database = yield* Database;
					const now = new Date(yield* Clock.currentTimeMillis);
					const saved = yield* database
						.run(async (db) => {
							await dropClaimOn(db, serverId);
							await dropWorkshopRunOn(db, serverId, now);
							return writeServerAccess(db, serverId, access, now);
						})
						.pipe(orUnavailable("Could not save server access"));
					// The live server list leaves a private server out.
					yield* (yield* BootstrapCache).invalidate;
					return c.json({ saved: true, serverId, ...saved });
				}
			)
		)
	);
}
