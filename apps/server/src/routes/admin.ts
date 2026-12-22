import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { requireAdmin } from "../admin-access";
import type { StoredRenownConfig } from "../domain";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	route,
} from "../http";
import {
	adminConfigContractsProblem,
	adminConfigSchema,
	adminConfigTunablesProblem,
} from "../schemas";
import {
	seasonDatesProblem,
	withoutSeasonAnswer,
	withSeasonMonthlyFrom,
} from "../season-admin";
import { Auth } from "../services/auth";
import { BootstrapCache } from "../services/bootstrap-cache";
import { Database } from "../services/database";
import { readRenownConfig } from "../store";
import { saveTunables } from "../tunables-store";

/** The game configuration an admin reads and replaces. */
export function registerAdminRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/admin/config",
		route(
			Effect.fn("GET /api/renown/admin/config")(function* (c) {
				yield* requireAdmin(c);
				// Window edits have their own page and route (admin-rotations.ts).
				const { playlistOverrides: _edits, ...config } =
					yield* readRenownConfig;
				return c.json(withSeasonMonthlyFrom(config));
			})
		)
	);

	app.post(
		"/api/renown/admin/config",
		route(
			Effect.fn("POST /api/renown/admin/config")(function* (c) {
				const database = yield* Database;
				const cache = yield* BootstrapCache;
				yield* requireAdmin(c, "critical");
				yield* requireJson(c, "Config payload must be JSON");
				// The answer's own fields come back with the config; they are not saved.
				const body = withoutSeasonAnswer(yield* jsonBody(c));
				// Name a broken bonus objective instead of the generic answer.
				const contractsProblem = adminConfigContractsProblem(body);
				if (contractsProblem) {
					return yield* refuse(400, contractsProblem);
				}
				// And an out-of-range tunable or a broken boss edit by name.
				const tunablesProblem = adminConfigTunablesProblem(body);
				if (tunablesProblem) {
					return yield* refuse(400, tunablesProblem);
				}
				const config = yield* decode(
					adminConfigSchema,
					body,
					400,
					"Invalid admin configuration"
				);
				const datesProblem = seasonDatesProblem(config.season);
				if (datesProblem) {
					return yield* refuse(400, datesProblem);
				}
				const { bossOverrides, tunables, ...rest } = config;
				yield* database
					.run((db) =>
						db
							.collection<StoredRenownConfig>("renown_game_config")
							.updateOne(
								{ _id: "current" },
								{ $set: { ...rest, updatedAt: new Date() } },
								{ upsert: true }
							)
					)
					.pipe(orUnavailable("Could not persist admin configuration"));
				// Tunables and the boss layer keep a change history.
				if (tunables !== undefined || bossOverrides !== undefined) {
					const auth = yield* Auth;
					const user = (yield* auth.session(c.req.raw.headers))?.user as
						| { id?: unknown; name?: unknown }
						| undefined;
					yield* saveTunables(
						{
							...(tunables === undefined ? {} : { tunables }),
							...(bossOverrides === undefined ? {} : { bossOverrides }),
						},
						{
							id: typeof user?.id === "string" ? user.id : "unknown",
							name: typeof user?.name === "string" ? user.name : "",
						},
						new Date(yield* Clock.currentTimeMillis)
					).pipe(orUnavailable("Could not persist admin configuration"));
				}
				yield* cache.invalidate;
				return c.json({ saved: true, ...withSeasonMonthlyFrom(config) }, 202);
			})
		)
	);
}
