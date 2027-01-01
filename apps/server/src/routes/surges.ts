import {
	DEFAULT_SURGE_CONFIG,
	SURGE_ID_PATTERN,
	SURGE_LIMITS,
	SURGES_EVENT,
	type SurgeConfig,
	type SurgeKind,
	surgeConfigProblem,
	surgesAnswer,
	surgeTimeline,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { requireAdmin } from "../admin-access";
import { publishEvent } from "../events";
import {
	type AppContext,
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireGameServer,
	requireJson,
	requireSession,
	route,
} from "../http";
import { softly } from "../lib/or-default";
import { Auth } from "../services/auth";
import { Database } from "../services/database";
import { requireSteamId } from "../steam-required";
import { closeSurgeNotices, noticeSurgeStarting } from "../surge-notices";
import {
	cancelSurge,
	readSurgeReminder,
	readSurgeSetup,
	SURGE_STATE,
	saveSurgeConfig,
	serverSurgesAnswer,
	setSurgeReminder,
	startSurge,
	watchForFlashRush,
} from "../surge-store";
import { requireOwnSite } from "./queue";

// Surge events: Double XP Rushes and Overcharge Storms (game-data surges.ts,
// surge-store.ts, and the XP check on sync in surge-claims.ts).
//
//   GET  /api/renown/surges              what is on and what starts in 24 h
//   GET  /api/renown/surges/server       the same for game servers, with
//                                        Unix times and the effect numbers
//   GET  /api/renown/surges/remind       whether the merc gets a bell 10
//   POST /api/renown/surges/remind       minutes before each event (opt-in)
//   GET  /api/renown/admin/surges        settings, the next 48 h, the watch
//   PUT  /api/renown/admin/surges/config replaces the settings
//   POST /api/renown/admin/surges/start  starts one after the 10 minute notice
//   POST /api/renown/admin/surges/:id/cancel  cancels one not started yet

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const NO_STORE = { "Cache-Control": "no-store" };
const UNAVAILABLE = "Surge events are not available right now";
const HOUR = 3_600_000;

const remindSchema = z.object({ on: z.boolean() }).strict();
const startSchema = z
	.object({ kind: z.enum(["double_xp", "overcharge"]) })
	.strict();

/** The plan changed: every open site asks for it again (game-data events.ts). */
function pushSurges(): void {
	publishEvent("surges", SURGES_EVENT, {});
}

/** The signed-in merc's Steam id; reminders go to it. */
const requireSteamMerc = Effect.fnUntraced(function* (c: AppContext) {
	const session = yield* requireSession(c, PRIVATE);
	return yield* requireSteamId(session.user.id, "surges", PRIVATE);
});

/** The admin's name as kept with a change, never a Steam id. */
const adminName = Effect.fnUntraced(function* (c: AppContext) {
	const auth = yield* Auth;
	const user = (yield* auth.session(c.req.raw.headers))?.user as
		| { name?: unknown }
		| undefined;
	const name =
		typeof user?.name === "string" ? user.name.trim().slice(0, 64) : "";
	return name && !/^[0-9]{17}$/.test(name) ? name : "Admin";
});

export function registerSurgeRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/surges",
		route(
			Effect.fn("GET /api/renown/surges")(function* (c) {
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const setup = yield* database
					.run((db) => readSurgeSetup(db, now))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(surgesAnswer(now, setup.config, setup.overrides), 200, {
					"Cache-Control": "public, max-age=15",
				});
			})
		)
	);

	// Each game server asks every 60 seconds. The asking also runs the Flash
	// Rush watch, so it needs no timer of its own, and the reminders, which
	// have one for the time no server asks (surge-notices.ts).
	app.get(
		"/api/renown/surges/server",
		route(
			Effect.fn("GET /api/renown/surges/server")(function* (c) {
				const database = yield* Database;
				const gameServers = yield* requireGameServer(
					c,
					"Surge endpoint is not configured"
				);
				if (!gameServers.isKnown(c.req.query("serverId") ?? "")) {
					return yield* refuse(403, "Unknown sync server");
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				let setup = yield* database
					.run((db) => readSurgeSetup(db, now))
					.pipe(orUnavailable(UNAVAILABLE));
				const flash = yield* database
					.run((db) => watchForFlashRush(db, setup, now))
					.pipe(
						softly("Renown could not run the Flash Rush watch", () => null)
					);
				if (flash) {
					pushSurges();
					yield* Effect.logInfo(
						`Renown added a Flash Rush: ${flash.id} at ${flash.startsAt}`
					);
					setup = {
						...setup,
						overrides: {
							...setup.overrides,
							extra: [...setup.overrides.extra, flash],
						},
					};
				}
				const current = setup;
				yield* database
					.run((db) => noticeSurgeStarting(db, current, now))
					.pipe(softly("Renown could not send surge reminders", () => 0));
				return c.json(serverSurgesAnswer(now, setup), 200, NO_STORE);
			})
		)
	);

	app.get(
		"/api/renown/surges/remind",
		route(
			Effect.fn("GET /api/renown/surges/remind")(function* (c) {
				const database = yield* Database;
				const steamId = yield* requireSteamMerc(c);
				const on = yield* database
					.run((db) => readSurgeReminder(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ on }, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/surges/remind",
		route(
			Effect.fn("POST /api/renown/surges/remind")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(
					c,
					"Surge reminders take requests from Renown only"
				);
				const steamId = yield* requireSteamMerc(c);
				yield* requireJson(c, "Reminder must be JSON");
				const body = yield* decode(
					remindSchema,
					yield* jsonBody(c),
					400,
					"Invalid reminder"
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				yield* database
					.run((db) => setSurgeReminder(db, steamId, body.on, now))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ on: body.on }, 200, PRIVATE);
			})
		)
	);

	/** The Admin page's whole view, answered after every change too. */
	const adminView = (now: Date) =>
		Effect.gen(function* () {
			const database = yield* Database;
			return yield* database
				.run(async (db) => {
					const setup = await readSurgeSetup(db, now);
					const cancelled = new Set(setup.overrides.cancelled);
					const events = surgeTimeline(
						new Date(now.getTime() - HOUR),
						new Date(now.getTime() + 48 * HOUR),
						setup.config,
						{ cancelled: [], extra: setup.overrides.extra }
					).map((surge) => ({ ...surge, cancelled: cancelled.has(surge.id) }));
					const state = await db
						.collection<{
							_id: string;
							players?: unknown;
							quietSince?: unknown;
						}>(SURGE_STATE)
						.findOne({ _id: "network" });
					return {
						config: setup.config,
						defaults: DEFAULT_SURGE_CONFIG,
						events,
						limits: SURGE_LIMITS,
						network: {
							players:
								typeof state?.players === "number" ? state.players : null,
							quietSince:
								state?.quietSince instanceof Date
									? state.quietSince.toISOString()
									: null,
						},
						now: now.toISOString(),
					};
				})
				.pipe(orUnavailable(UNAVAILABLE));
		});

	app.get(
		"/api/renown/admin/surges",
		route(
			Effect.fn("GET /api/renown/admin/surges")(function* (c) {
				yield* requireAdmin(c);
				const now = new Date(yield* Clock.currentTimeMillis);
				return c.json(yield* adminView(now), 200, NO_STORE);
			})
		)
	);

	app.put(
		"/api/renown/admin/surges/config",
		route(
			Effect.fn("PUT /api/renown/admin/surges/config")(function* (c) {
				const database = yield* Database;
				yield* requireAdmin(c, "critical");
				yield* requireJson(c, "Surge settings must be JSON");
				const body = yield* jsonBody(c);
				const problem = surgeConfigProblem(body);
				if (problem) {
					return yield* refuse(400, problem);
				}
				const source = body as SurgeConfig;
				// Only the known fields are kept.
				const config: SurgeConfig = {
					double_xp: {
						enabled: source.double_xp.enabled,
						minutes: source.double_xp.minutes,
						perDay: source.double_xp.perDay,
					},
					flash: { enabled: source.flash.enabled, perDay: source.flash.perDay },
					overcharge: {
						enabled: source.overcharge.enabled,
						minutes: source.overcharge.minutes,
						perDay: source.overcharge.perDay,
					},
					weekdayWeights: [...source.weekdayWeights],
					weekendWeights: [...source.weekendWeights],
				};
				const by = yield* adminName(c);
				const now = new Date(yield* Clock.currentTimeMillis);
				yield* database
					.run((db) => saveSurgeConfig(db, config, by, now))
					.pipe(orUnavailable("Could not save the surge settings"));
				pushSurges();
				return c.json(yield* adminView(now), 200, NO_STORE);
			})
		)
	);

	app.post(
		"/api/renown/admin/surges/start",
		route(
			Effect.fn("POST /api/renown/admin/surges/start")(function* (c) {
				const database = yield* Database;
				yield* requireAdmin(c, "critical");
				yield* requireJson(c, "Surge start must be JSON");
				const body = yield* decode(
					startSchema,
					yield* jsonBody(c),
					400,
					"Name the event: double_xp or overcharge"
				);
				const kind: SurgeKind = body.kind;
				const by = yield* adminName(c);
				const now = new Date(yield* Clock.currentTimeMillis);
				const result = yield* database
					.run((db) => startSurge(db, kind, by, now))
					.pipe(orUnavailable(UNAVAILABLE));
				if ("error" in result) {
					return yield* refuse(result.status, result.error);
				}
				pushSurges();
				return c.json(
					{ started: result.surge, ...(yield* adminView(now)) },
					201,
					NO_STORE
				);
			})
		)
	);

	app.post(
		"/api/renown/admin/surges/:id/cancel",
		route(
			Effect.fn("POST /api/renown/admin/surges/:id/cancel")(function* (c) {
				const database = yield* Database;
				yield* requireAdmin(c, "critical");
				const id = c.req.param("id") ?? "";
				if (!SURGE_ID_PATTERN.test(id)) {
					return yield* refuse(404, "No upcoming event has this id");
				}
				const by = yield* adminName(c);
				const now = new Date(yield* Clock.currentTimeMillis);
				const result = yield* database
					.run((db) => cancelSurge(db, id, by, now))
					.pipe(orUnavailable(UNAVAILABLE));
				if ("error" in result) {
					return yield* refuse(result.status, result.error);
				}
				yield* database
					.run((db) => closeSurgeNotices(db, id, now))
					.pipe(
						softly(
							"Renown could not take back surge reminders",
							() => undefined
						)
					);
				pushSurges();
				return c.json(
					{ cancelled: result.cancelled, ...(yield* adminView(now)) },
					200,
					NO_STORE
				);
			})
		)
	);
}
