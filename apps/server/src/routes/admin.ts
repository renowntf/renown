import { Effect } from "effect";
import type { Hono } from "hono";

import type { StoredRenownConfig } from "../domain";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	requireAdmin,
	requireJson,
	route,
} from "../http";
import { adminConfigSchema } from "../schemas";
import { BootstrapCache } from "../services/bootstrap-cache";
import { Database } from "../services/database";
import { readRenownConfig } from "../store";

/** The game configuration an admin reads and replaces. */
export function registerAdminRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/admin/config",
		route(
			Effect.fn("GET /api/renown/admin/config")(function* (c) {
				yield* requireAdmin(c);
				return c.json(yield* readRenownConfig);
			})
		)
	);

	app.post(
		"/api/renown/admin/config",
		route(
			Effect.fn("POST /api/renown/admin/config")(function* (c) {
				const database = yield* Database;
				const cache = yield* BootstrapCache;
				yield* requireAdmin(c);
				yield* requireJson(c, "Config payload must be JSON");
				const config = yield* decode(
					adminConfigSchema,
					yield* jsonBody(c),
					400,
					"Invalid admin configuration"
				);
				yield* database
					.run((db) =>
						db
							.collection<StoredRenownConfig>("renown_game_config")
							.updateOne(
								{ _id: "current" },
								{ $set: { ...config, updatedAt: new Date() } },
								{ upsert: true }
							)
					)
					.pipe(orUnavailable("Could not persist admin configuration"));
				yield* cache.invalidate;
				return c.json({ saved: true, ...config }, 202);
			})
		)
	);
}
