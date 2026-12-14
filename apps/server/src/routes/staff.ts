import {
	STAFF_ALL_SERVERS,
	STAFF_BAN_MAX_MINUTES,
	STAFF_FLAGS,
	STAFF_NAME_MAX,
	STAFF_REASON_MAX,
	STAFF_ROLES,
	STAFF_STEAM_ID,
	type StaffActor,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { requireChatStaff } from "../chat/chat-staff";
import {
	type AppContext,
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireGameServer,
	requireJson,
	route,
} from "../http";
import { Database } from "../services/database";
import { GameServers } from "../services/game-servers";
import { noteStaffSync, readGameStaff, readStaffView } from "../staff-store";
import { requestedWait, waitForStaffChange } from "../staff-push";
import {
	banStaff,
	gameActor,
	removeStaffAdmin,
	saveStaffAdmin,
	unbanStaff,
} from "../staff-writes";
import { findSteamIdForUser } from "../store";
import { requireOwnSite } from "./queue";

// Server staff (game-data staff.ts): the admin list and bans every game
// server fetches, and the staff page that changes them. The web routes call
// `requireAdmin` first (through chat-staff.ts); the game routes take the
// sync token, like every other game server call.

const PRIVATE = {
	"Cache-Control": "private, no-store",
	Vary: "Cookie",
} as const;
const GAME = { "Cache-Control": "no-store" } as const;
const UNAVAILABLE = "Staff lists are not available right now";
const OWN_SITE = "Staff changes come from Renown only";

const steamIdSchema = z.string().regex(STAFF_STEAM_ID);
const serverIdSchema = z.string().min(1).max(64);
const oneLine = (max: number) =>
	z
		.string()
		.transform((value) => value.replace(/\s+/g, " ").trim())
		.pipe(z.string().min(1).max(max));

const adminSchema = z
	.object({
		flags: z.string().regex(STAFF_FLAGS),
		immunity: z.number().int().min(0).max(100),
		name: oneLine(STAFF_NAME_MAX),
		role: z.enum(STAFF_ROLES),
		servers: z.array(serverIdSchema).min(1).max(20),
		steamId: steamIdSchema,
	})
	.strict();

const banSchema = z
	.object({
		minutes: z.number().int().min(1).max(STAFF_BAN_MAX_MINUTES).nullable(),
		name: z
			.string()
			.max(STAFF_NAME_MAX * 2)
			.optional(),
		reason: oneLine(STAFF_REASON_MAX),
		servers: z.array(serverIdSchema).min(1).max(20),
		steamId: steamIdSchema,
	})
	.strict();

// What staff_sync.smx sends for a ban or unban typed in game. SourceMod's
// 0 minutes is a permanent ban.
const gameBanSchema = z.object({
	action: z.enum(["ban", "unban"]),
	bySteamId64: steamIdSchema.optional(),
	minutes: z.number().int().min(0).optional(),
	reason: z
		.string()
		.max(STAFF_REASON_MAX * 2)
		.optional(),
	server: serverIdSchema.optional(),
	steamId64: steamIdSchema,
});

/** The admin of a write, on a request from Renown's own pages. */
const requireStaffWrite = Effect.fnUntraced(function* (c: AppContext) {
	const staff = yield* requireChatStaff(c);
	yield* requireOwnSite(c, OWN_SITE);
	return { id: staff.id, name: staff.name || "Admin" } satisfies StaffActor;
});

/** A 400 unless every server named is "*" or one the API knows. */
const requireKnownServers = Effect.fnUntraced(function* (
	servers: readonly string[]
) {
	const gameServers = yield* GameServers;
	if (
		servers.some((id) => id !== STAFF_ALL_SERVERS && !gameServers.isKnown(id))
	) {
		return yield* refuse(400, "Unknown server", PRIVATE);
	}
});

/** The staff view after a change, so the page shows it at once. */
const staffAnswer = Effect.fnUntraced(function* (c: AppContext, now: Date) {
	const database = yield* Database;
	const gameServers = yield* GameServers;
	const answer = yield* database
		.run((db) => readStaffView(db, gameServers.ids(), now))
		.pipe(orUnavailable(UNAVAILABLE));
	return c.json(answer, 200, PRIVATE);
});

export function registerStaffRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/admin/staff",
		route(
			Effect.fn("GET /api/renown/admin/staff")(function* (c) {
				yield* requireChatStaff(c);
				return yield* staffAnswer(c, new Date(yield* Clock.currentTimeMillis));
			})
		)
	);

	// Adds an admin, or changes the one with that Steam ID.
	app.post(
		"/api/renown/admin/staff/admins",
		route(
			Effect.fn("POST /api/renown/admin/staff/admins")(function* (c) {
				const database = yield* Database;
				const staff = yield* requireStaffWrite(c);
				yield* requireJson(c, "An admin must be JSON");
				const admin = yield* decode(
					adminSchema,
					yield* jsonBody(c),
					400,
					"An admin needs a Steam ID, a name, a role, flags and servers"
				);
				yield* requireKnownServers(admin.servers);
				const now = new Date(yield* Clock.currentTimeMillis);
				yield* database
					.run((db) => saveStaffAdmin(db, admin, staff, now))
					.pipe(orUnavailable(UNAVAILABLE));
				return yield* staffAnswer(c, now);
			})
		)
	);

	app.delete(
		"/api/renown/admin/staff/admins/:steamId",
		route(
			Effect.fn("DELETE /api/renown/admin/staff/admins/:steamId")(
				function* (c) {
					const database = yield* Database;
					const staff = yield* requireStaffWrite(c);
					const steamId = yield* decode(
						steamIdSchema,
						c.req.param("steamId"),
						404,
						"No such admin"
					);
					const now = new Date(yield* Clock.currentTimeMillis);
					const removed = yield* database
						.run((db) => removeStaffAdmin(db, steamId, staff, now))
						.pipe(orUnavailable(UNAVAILABLE));
					if (!removed) {
						return yield* refuse(404, "No such admin", PRIVATE);
					}
					return yield* staffAnswer(c, now);
				}
			)
		)
	);

	app.post(
		"/api/renown/admin/staff/bans",
		route(
			Effect.fn("POST /api/renown/admin/staff/bans")(function* (c) {
				const database = yield* Database;
				const staff = yield* requireStaffWrite(c);
				yield* requireJson(c, "A ban must be JSON");
				const ban = yield* decode(
					banSchema,
					yield* jsonBody(c),
					400,
					`A ban names a Steam ID and a reason, and lasts 1 to ${STAFF_BAN_MAX_MINUTES} minutes or for good`
				);
				yield* requireKnownServers(ban.servers);
				if ((yield* findSteamIdForUser(staff.id)) === ban.steamId) {
					return yield* refuse(400, "You cannot ban yourself", PRIVATE);
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				yield* database
					.run((db) => banStaff(db, ban, staff, "web", now))
					.pipe(orUnavailable(UNAVAILABLE));
				return yield* staffAnswer(c, now);
			})
		)
	);

	app.delete(
		"/api/renown/admin/staff/bans/:steamId",
		route(
			Effect.fn("DELETE /api/renown/admin/staff/bans/:steamId")(function* (c) {
				const database = yield* Database;
				const staff = yield* requireStaffWrite(c);
				const steamId = yield* decode(
					steamIdSchema,
					c.req.param("steamId"),
					404,
					"No such ban"
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				const lifted = yield* database
					.run((db) => unbanStaff(db, steamId, staff, "web", now))
					.pipe(orUnavailable(UNAVAILABLE));
				if (!lifted) {
					return yield* refuse(404, "No such ban", PRIVATE);
				}
				return yield* staffAnswer(c, now);
			})
		)
	);

	// A game server's admins and bans. The answer's version doubles as its
	// ETag, so a server that already has it gets a bare 304. Either way the
	// server counts as synced for the staff page.
	app.get(
		"/api/game/staff",
		route(
			Effect.fn("GET /api/game/staff")(function* (c) {
				const database = yield* Database;
				const gameServers = yield* requireGameServer(
					c,
					"Staff sync is not configured"
				);
				const serverId = c.req.query("server") ?? "";
				if (!gameServers.isKnown(serverId)) {
					return yield* refuse(403, "Unknown server", GAME);
				}
				const sent = c.req.header("if-none-match") ?? "";
				const has = (version: string) =>
					sent.split(",").some((tag) => tag.trim() === `"${version}"`);
				const wait = requestedWait(c.req.query("wait"));
				const read = Effect.gen(function* () {
					const now = new Date(yield* Clock.currentTimeMillis);
					return yield* database
						.run(async (db) => {
							const staff = await readGameStaff(db, serverId, now);
							await noteStaffSync(db, serverId, now);
							return staff;
						})
						.pipe(orUnavailable(UNAVAILABLE));
				});
				let answer = yield* read;
				// The push (staff-push.ts): a server that has the newest list
				// waits here for the next change instead of asking again.
				if (wait > 0 && has(answer.version)) {
					yield* Effect.promise(() => waitForStaffChange(wait * 1000));
					answer = yield* read;
				}
				const etag = `"${answer.version}"`;
				if (has(answer.version)) {
					return c.body(null, 304, { ...GAME, ETag: etag });
				}
				return c.json(answer, 200, { ...GAME, ETag: etag });
			})
		)
	);

	// A ban or unban typed in game (sm_ban, sm_addban, sm_unban). It lands on
	// the site for every server.
	app.post(
		"/api/game/staff/bans",
		route(
			Effect.fn("POST /api/game/staff/bans")(function* (c) {
				const database = yield* Database;
				const gameServers = yield* requireGameServer(
					c,
					"Staff sync is not configured"
				);
				yield* requireJson(c, "A ban must be JSON");
				const ban = yield* decode(
					gameBanSchema,
					yield* jsonBody(c),
					400,
					"A ban names an action and a Steam ID"
				);
				if (ban.server !== undefined && !gameServers.isKnown(ban.server)) {
					return yield* refuse(403, "Unknown server", GAME);
				}
				const where = ban.server ? `, typed on ${ban.server}` : "";
				const now = new Date(yield* Clock.currentTimeMillis);
				const done = yield* database
					.run(async (db) => {
						const actor = await gameActor(db, ban.bySteamId64);
						if (ban.action === "unban") {
							return await unbanStaff(
								db,
								ban.steamId64,
								actor,
								"game",
								now,
								where
							);
						}
						const minutes = ban.minutes
							? Math.min(ban.minutes, STAFF_BAN_MAX_MINUTES)
							: null;
						const reason =
							(ban.reason ?? "")
								.replace(/\s+/g, " ")
								.trim()
								.slice(0, STAFF_REASON_MAX) || "Banned in game";
						await banStaff(
							db,
							{
								minutes,
								reason,
								servers: [STAFF_ALL_SERVERS],
								steamId: ban.steamId64,
							},
							actor,
							"game",
							now,
							where
						);
						return true;
					})
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ done }, 200, GAME);
			})
		)
	);
}
