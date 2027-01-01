import {
	confirmActions,
	STAFF_ALL_SERVERS,
	STAFF_BAN_MAX_MINUTES,
	STAFF_FLAGS,
	STAFF_NAME_MAX,
	STAFF_REASON_MAX,
	SERVER_STAFF_ROLES,
	STAFF_STEAM_ID,
	type StaffActor,
	type StaffAdmin,
	type StaffPower,
	type StaffViewer,
	staffIp,
	staffMay,
	staffMayChange,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { requireArea } from "../admin-access";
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
import { changedMeanwhile, OLD_PAGE } from "../lib/stale-page";
import { requireConfirmation } from "../second-step-guard";
import { Database } from "../services/database";
import { GameServers } from "../services/game-servers";
import {
	allAdmins,
	noteStaffSync,
	readGameStaff,
	readStaffView,
	staffViewerOf,
} from "../staff-store";
import { requestedWait, waitForStaffChange } from "../staff-push";
import { ANOTHER_BAN, isAnotherBan, staffBanRefusal } from "../staff-ban-over";
import { banStaff, unbanStaff, unbanStaffIpById } from "../staff-bans";
import { removeStaffAdmin, saveStaffAdmin } from "../staff-writes";
import { requireOwnSite } from "./queue";

// Server staff (game-data staff.ts): the admin list and bans every game
// server fetches, and the staff page that changes them. The web routes take
// a session with the site's admin role (403 for anyone else, signed out too), then
// the power the change needs (game-data staffMay); the game routes take the
// sync token, like every other game server call. Bans typed in game and
// StAC's: staff-game-bans.ts.

const PRIVATE = {
	"Cache-Control": "private, no-store",
	Vary: "Cookie",
} as const;
const GAME = { "Cache-Control": "no-store" } as const;
const UNAVAILABLE = "Staff lists are not available right now";
const OWN_SITE = "Staff changes come from Renown only";

const steamIdSchema = z.string().regex(STAFF_STEAM_ID);
const serverIdSchema = z.string().min(1).max(64);
/** An IPv4 address a player can have (game-data staffIp). */
export const staffIpSchema = z
	.string()
	.max(40)
	.transform((value, context) => {
		const ip = staffIp(value);
		if (!ip) {
			context.addIssue({ code: "custom", message: "Not a player's IP" });
			return z.NEVER;
		}
		return ip;
	});
const oneLine = (max: number) =>
	z
		.string()
		.transform((value) => value.replace(/\s+/g, " ").trim())
		.pipe(z.string().min(1).max(max));

const adminSchema = z
	.object({
		add: z.literal(true).optional(),
		flags: z.string().regex(STAFF_FLAGS),
		from: z.string().max(40).optional(),
		immunity: z.number().int().min(0).max(100),
		name: oneLine(STAFF_NAME_MAX),
		role: z.enum(SERVER_STAFF_ROLES),
		servers: z.array(serverIdSchema).min(1).max(20),
		steamId: steamIdSchema,
	})
	.strict();

const banSchema = z
	.object({
		ip: staffIpSchema.optional(),
		minutes: z.number().int().min(1).max(STAFF_BAN_MAX_MINUTES).nullable(),
		name: z
			.string()
			.max(STAFF_NAME_MAX * 2)
			.optional(),
		over: z.string().max(40).optional(),
		reason: oneLine(STAFF_REASON_MAX),
		servers: z.array(serverIdSchema).min(1).max(20),
		steamId: steamIdSchema.optional(),
		withIp: z.boolean().optional(),
	})
	.strict()
	.refine((ban) => ban.steamId || (ban.ip && !ban.withIp));

type Staff = StaffActor & { you: StaffViewer };

const REFUSED: Readonly<Record<Exclude<StaffPower, "view">, string>> = {
	ban: "Banning takes the ban flag (d)",
	manage: "Only owners and admins change staff",
	unban: "Lifting a ban takes the unban flag (e)",
};

/**
 * The signed-in admin and their place on the staff list: 403 without the
 * site's admin role (signed out too) or the power asked for. The role is read
 * from the session on every request, never from the browser. A change must
 * also come from Renown's own pages.
 */
const requireStaff = Effect.fnUntraced(function* (
	c: AppContext,
	power: StaffPower
) {
	// The portal's Servers area (admin-access.ts): admins only, so a guest,
	// a merc and a mod all get the same 403.
	const member = yield* requireArea(c, "servers");
	const database = yield* Database;
	const actor: StaffActor = {
		id: member.id,
		name: member.name.trim() || "Admin",
	};
	const you = yield* database
		.run((db) => staffViewerOf(db, actor))
		.pipe(orUnavailable(UNAVAILABLE));
	if (power !== "view") {
		if (!staffMay(you, power)) {
			return yield* refuse(403, REFUSED[power], PRIVATE);
		}
		yield* requireOwnSite(c, OWN_SITE);
	}
	return { ...actor, you } satisfies Staff;
});

/** The admin with this Steam ID, on the list or a site owner. */
const findAdmin = Effect.fnUntraced(function* (steamId: string) {
	const database = yield* Database;
	const admins = yield* database
		.run((db) => allAdmins(db))
		.pipe(orUnavailable(UNAVAILABLE));
	return admins.find((admin) => admin.steamId === steamId);
});

/**
 * A 403 unless the admin may change this one: only owners change owners, root
 * and site admins.
 */
const requireMayChange = Effect.fnUntraced(function* (
	staff: Staff,
	steamId: string,
	asked?: Pick<StaffAdmin, "flags" | "role">
) {
	const target = yield* findAdmin(steamId);
	if (target?.siteAdmin && staff.you.role !== "owner") {
		return yield* refuse(403, "Only an owner changes a site admin", PRIVATE);
	}
	if (![target, asked].every((row) => !row || staffMayChange(staff.you, row))) {
		return yield* refuse(403, "Only an owner changes an owner", PRIVATE);
	}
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

/** The staff view, also after a change so the page shows it at once. */
const staffAnswer = Effect.fnUntraced(function* (
	c: AppContext,
	staff: Staff,
	now: Date
) {
	const database = yield* Database;
	const gameServers = yield* GameServers;
	const answer = yield* database
		.run(async (db) =>
			readStaffView(db, gameServers.ids(), now, await staffViewerOf(db, staff))
		)
		.pipe(orUnavailable(UNAVAILABLE));
	return c.json(answer, 200, PRIVATE);
});

export function registerStaffRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/admin/staff",
		route(
			Effect.fn("GET /api/renown/admin/staff")(function* (c) {
				const staff = yield* requireStaff(c, "view");
				return yield* staffAnswer(
					c,
					staff,
					new Date(yield* Clock.currentTimeMillis)
				);
			})
		)
	);

	// Adds an admin (`add`), or changes the entry of that Steam ID that the page
	// showed (`from`), so two owners never overwrite each other's entry.
	app.post(
		"/api/renown/admin/staff/admins",
		route(
			Effect.fn("POST /api/renown/admin/staff/admins")(function* (c) {
				const database = yield* Database;
				const staff = yield* requireStaff(c, "manage");
				yield* requireJson(c, "An admin must be JSON");
				const admin = yield* decode(
					adminSchema,
					yield* jsonBody(c),
					400,
					"An admin needs a Steam ID, a name, a role, flags and servers"
				);
				yield* requireKnownServers(admin.servers);
				yield* requireMayChange(staff, admin.steamId, admin);
				yield* requireConfirmation(
					c,
					confirmActions.serverAdmin(admin.steamId)
				);
				if (!(admin.add || admin.from)) {
					return yield* refuse(409, OLD_PAGE, PRIVATE);
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				const saved = yield* database
					.run((db) => saveStaffAdmin(db, admin, staff, now))
					.pipe(orUnavailable(UNAVAILABLE));
				if (saved === "changed") {
					return yield* refuse(
						409,
						changedMeanwhile("this admin's entry"),
						PRIVATE
					);
				}
				if (saved === "listed") {
					return yield* refuse(
						409,
						"This admin is on the list already. Nothing was saved.",
						PRIVATE
					);
				}
				return yield* staffAnswer(c, staff, now);
			})
		)
	);

	app.delete(
		"/api/renown/admin/staff/admins/:steamId",
		route(
			Effect.fn("DELETE /api/renown/admin/staff/admins/:steamId")(
				function* (c) {
					const database = yield* Database;
					const staff = yield* requireStaff(c, "manage");
					const steamId = yield* decode(
						steamIdSchema,
						c.req.param("steamId"),
						404,
						"No such admin"
					);
					yield* requireMayChange(staff, steamId);
					yield* requireConfirmation(c, confirmActions.serverAdmin(steamId));
					const now = new Date(yield* Clock.currentTimeMillis);
					const removed = yield* database
						.run((db) => removeStaffAdmin(db, steamId, staff, now))
						.pipe(orUnavailable(UNAVAILABLE));
					if (!removed) {
						return yield* refuse(404, "No such admin", PRIVATE);
					}
					return yield* staffAnswer(c, staff, now);
				}
			)
		)
	);

	// A ban weaker than the one in force is refused with that one, until the
	// request names it (staff-ban-over.ts).
	app.post(
		"/api/renown/admin/staff/bans",
		route(
			Effect.fn("POST /api/renown/admin/staff/bans")(function* (c) {
				const database = yield* Database;
				const staff = yield* requireStaff(c, "ban");
				yield* requireJson(c, "A ban must be JSON");
				const ban = yield* decode(
					banSchema,
					yield* jsonBody(c),
					400,
					`A ban names a Steam ID or an IPv4 address and a reason, and lasts 1 to ${STAFF_BAN_MAX_MINUTES} minutes or for good`
				);
				yield* requireKnownServers(ban.servers);
				if (ban.steamId && staff.you.steamId === ban.steamId) {
					return yield* refuse(400, "You cannot ban yourself", PRIVATE);
				}
				// A ban on every server also locks the site account, so an owner
				// steps down (another role, or off the list) before a ban.
				const target = ban.steamId ? yield* findAdmin(ban.steamId) : undefined;
				if (target?.role === "owner") {
					return yield* refuse(403, "An owner cannot be banned", PRIVATE);
				}
				if (target?.siteAdmin && staff.you.role !== "owner") {
					return yield* refuse(403, "Only an owner bans a site admin", PRIVATE);
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				const asked = {
					...ban,
					expiresAt:
						ban.minutes === null
							? null
							: new Date(now.getTime() + ban.minutes * 60_000),
					ip: ban.ip ?? null,
					steamId: ban.steamId ?? null,
				};
				const refusal = yield* database
					.run(async (db) => {
						const refused = await staffBanRefusal(db, asked, staff.you, now);
						if (!refused) {
							const actor = { id: staff.id, name: staff.name };
							await banStaff(db, asked, { actor, from: "web", now });
						}
						return refused;
					})
					.pipe(orUnavailable(UNAVAILABLE));
				return refusal
					? c.json(refusal.body, refusal.status, PRIVATE)
					: yield* staffAnswer(c, staff, now);
			})
		)
	);

	// A lift names the ban the page showed by its `at`: a newer one stays.
	app.delete(
		"/api/renown/admin/staff/bans/:steamId",
		route(
			Effect.fn("DELETE /api/renown/admin/staff/bans/:steamId")(function* (c) {
				const database = yield* Database;
				const staff = yield* requireStaff(c, "unban");
				const steamId = yield* decode(
					steamIdSchema,
					c.req.param("steamId"),
					404,
					"No such ban"
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				const lifted = yield* database
					.run(async (db) =>
						(await isAnotherBan(db, { steamId }, c.req.query("at")))
							? "another"
							: unbanStaff(db, steamId, {
									actor: { id: staff.id, name: staff.name },
									from: "web",
									now,
								})
					)
					.pipe(orUnavailable(UNAVAILABLE));
				if (lifted === "another") {
					return yield* refuse(409, ANOTHER_BAN, PRIVATE);
				}
				if (!lifted) {
					return yield* refuse(404, "No such ban", PRIVATE);
				}
				return yield* staffAnswer(c, staff, now);
			})
		)
	);

	// By the ban's id, so no address is in a request's path or a log of one.
	// An IP banned with an account is lifted with it.
	app.delete(
		"/api/renown/admin/staff/ip-bans/:id",
		route(
			Effect.fn("DELETE /api/renown/admin/staff/ip-bans/:id")(function* (c) {
				const database = yield* Database;
				const staff = yield* requireStaff(c, "unban");
				const id = yield* decode(
					z.string().uuid(),
					c.req.param("id"),
					404,
					"No such ban"
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				const lifted = yield* database
					.run(async (db) =>
						(await isAnotherBan(db, { id }, c.req.query("at")))
							? "another"
							: unbanStaffIpById(db, id, {
									actor: { id: staff.id, name: staff.name },
									from: "web",
									now,
								})
					)
					.pipe(orUnavailable(UNAVAILABLE));
				if (lifted === "another") {
					return yield* refuse(409, ANOTHER_BAN, PRIVATE);
				}
				if (!lifted) {
					return yield* refuse(404, "No such ban", PRIVATE);
				}
				return yield* staffAnswer(c, staff, now);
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
}
