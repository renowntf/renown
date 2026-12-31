import { emptyAdminListProblem } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { requireAdmin } from "../admin-access";
import { isConfigSave, logConfigSave, saveIdOf } from "../config-log";
import { readConfigToEdit, saveConfigOver } from "../config-store";
import {
	type AppEnv,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	route,
} from "../http";
import { softly } from "../lib/or-default";
import { adminConfigProblem, adminConfigSchema } from "../schemas";
import {
	savedVersion,
	seasonDatesProblem,
	withoutSeasonAnswer,
	withSeasonMonthlyFrom,
} from "../season-admin";
import { BootstrapCache } from "../services/bootstrap-cache";
import { Database } from "../services/database";
import { saveTunables } from "../tunables-store";
import { refuseUnreadTunables } from "../tunables-unread";

const NOT_READ =
	"The saved settings could not be read, so they are not shown. Nothing was changed.";
const NOT_SAVED = "Could not persist admin configuration";
/** Also for a page from before saves carried a version. */
const CHANGED_SINCE =
	"These settings changed since this page read them. Nothing was saved. Reload the page, then make your changes again.";

/** The game configuration an admin reads and replaces. */
export function registerAdminRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/admin/config",
		route(
			Effect.fn("GET /api/renown/admin/config")(function* (c) {
				yield* requireAdmin(c);
				// Window edits have their own page and route (admin-rotations.ts).
				const read = yield* readConfigToEdit.pipe(orUnavailable(NOT_READ));
				if (!read) {
					return yield* refuse(503, NOT_READ);
				}
				// A page whose save got no answer asks if this is that save.
				const saveId = saveIdOf(c.req.query("save"));
				const { version } = read;
				const saved =
					saveId !== null &&
					version !== null &&
					(yield* (yield* Database)
						.run((db) => isConfigSave(db, saveId, version))
						.pipe(softly("A settings save could not be looked up", () => false)));
				return c.json({
					...withSeasonMonthlyFrom(read.config),
					...(saveId ? { saved } : {}),
					version,
				});
			})
		)
	);

	app.post(
		"/api/renown/admin/config",
		route(
			Effect.fn("POST /api/renown/admin/config")(function* (c) {
				const database = yield* Database;
				const cache = yield* BootstrapCache;
				const staff = yield* requireAdmin(c, "critical");
				yield* requireJson(c, "Config payload must be JSON");
				const sent = yield* jsonBody(c);
				const version = savedVersion(sent);
				const saveId = saveIdOf(c.req.query("save"));
				// The answer's own fields come back with the config; they are not saved.
				const body = withoutSeasonAnswer(sent);
				const parsed = adminConfigSchema.safeParse(body);
				if (!parsed.success) {
					return yield* refuse(400, adminConfigProblem(parsed.error.issues));
				}
				const config = parsed.data;
				// What was sent, not `config`: there a list left out is empty too.
				const emptyProblem = emptyAdminListProblem(Object(body));
				if (emptyProblem) {
					return yield* refuse(400, `${emptyProblem} Nothing was saved.`);
				}
				const datesProblem = seasonDatesProblem(config.season);
				if (datesProblem) {
					return yield* refuse(400, datesProblem);
				}
				const { bossOverrides, tunables, ...rest } = config;
				if (version === undefined) {
					return yield* refuse(409, CHANGED_SINCE);
				}
				yield* refuseUnreadTunables(tunables);
				// Always later than the version it replaces, so no two are the same.
				const at = new Date(
					Math.max(
						yield* Clock.currentTimeMillis,
						(version?.getTime() ?? 0) + 1
					)
				);
				const written = yield* database
					.run((db) => saveConfigOver(db, version, rest, at))
					.pipe(orUnavailable(NOT_SAVED));
				if (!written) {
					return yield* refuse(409, CHANGED_SINCE);
				}
				// Tunables and the boss layer keep a change history.
				if (tunables !== undefined || bossOverrides !== undefined) {
					yield* saveTunables(
						{
							...(tunables === undefined ? {} : { tunables }),
							...(bossOverrides === undefined ? {} : { bossOverrides }),
						},
						{ id: staff.id, name: staff.name },
						at
					).pipe(orUnavailable(NOT_SAVED));
				}
				yield* database
					.run((db) => logConfigSave(db, staff, at, saveId))
					.pipe(softly("A settings save is not in the staff log", () => null));
				yield* cache.invalidate;
				return c.json(
					{
						saved: true,
						...withSeasonMonthlyFrom(config),
						version: at.toISOString(),
					},
					202
				);
			})
		)
	);
}
