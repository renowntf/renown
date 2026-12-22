import type { ServerBuildsView } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { requireAdmin } from "../admin-access";
import { type AppEnv, orUnavailable, route } from "../http";
import { masterHead, readHeartbeats, serverBuildRows } from "../server-builds";
import { Database } from "../services/database";
import { GameServers } from "../services/game-servers";

// The staff list of server builds (server-builds.ts).
//
//   GET /api/renown/admin/server-builds   admin: each game server on the
//       allow-list with its last heartbeat: address, map, players, the
//       Renown plugin and AOT builds it reported, and how its plugin stands
//       against master on GitHub. `master` is null when GitHub did not
//       answer; each `match` is then "unknown".

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export function registerServerBuildRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/admin/server-builds",
		route(
			Effect.fn("GET /api/renown/admin/server-builds")(function* (c) {
				yield* requireAdmin(c);
				const database = yield* Database;
				const gameServers = yield* GameServers;
				const documents = yield* database
					.run((db) =>
						readHeartbeats(db, (serverId) => gameServers.isKnown(serverId))
					)
					.pipe(orUnavailable("The server builds are not available right now"));
				const now = yield* Clock.currentTimeMillis;
				const master = yield* Effect.promise(() => masterHead(now));
				const servers = yield* Effect.promise(() =>
					serverBuildRows(documents, master)
				);
				const view: ServerBuildsView = { master, servers };
				return c.json(view, 200, NO_STORE);
			})
		)
	);
}
