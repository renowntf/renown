import {
	readStacReason,
	STAFF_ALL_SERVERS,
	STAFF_BAN_MAX_MINUTES,
	STAFF_NAME_MAX,
	STAFF_REASON_MAX,
	STAFF_STAC_REASON,
	STAFF_STEAM_ID,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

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
import { Database } from "../services/database";
import {
	addStaffIp,
	banStaff,
	type StaffChange,
	unbanStaff,
	unbanStaffIp,
} from "../staff-bans";
import { gameActor, STAC_ACTOR } from "../staff-writes";
import { staffIpSchema } from "./staff";

// Bans and unbans of the game servers (staff_sync.smx): typed in game
// (sm_ban, sm_addban, sm_banip, sm_unban) or made by StAC. Each lands on the
// site for every server. A server sends one until it gets an answer, so a ban
// carries its own key (counted once) and when it was made.

const GAME = { "Cache-Control": "no-store" } as const;
const UNAVAILABLE = "Staff lists are not available right now";
/** A ban a server kept while the site was away counts from then, this far back. */
const KEPT_MAX_MS = 30 * 24 * 3_600_000;

const steamIdSchema = z.string().regex(STAFF_STEAM_ID);

// SourceMod's 0 minutes is a permanent ban.
const gameBanSchema = z
	.object({
		action: z.enum(["ban", "unban", "add-ip"]),
		/** When it was made, in unix seconds. */
		at: z.number().int().positive().optional(),
		bySteamId64: steamIdSchema.optional(),
		ip: staffIpSchema.optional(),
		key: z
			.string()
			.regex(/^[\w-]{8,80}$/)
			.optional(),
		minutes: z.number().int().min(0).optional(),
		name: z
			.string()
			.max(STAFF_NAME_MAX * 4)
			.optional(),
		// A server sends as much as it keeps; banReason cuts it.
		reason: z.string().max(1024).optional(),
		server: z.string().min(1).max(64).optional(),
		/** StAC made the ban on its own. */
		stac: z.boolean().optional(),
		steamId64: steamIdSchema.optional(),
	})
	.refine((ban) =>
		ban.action === "add-ip" ? ban.steamId64 && ban.ip : ban.steamId64 || ban.ip
	);
type GameBan = z.infer<typeof gameBanSchema>;

function banStart(ban: GameBan, now: Date): number {
	const at = ban.at === undefined ? now.getTime() : ban.at * 1000;
	return Math.min(Math.max(at, now.getTime() - KEPT_MAX_MS), now.getTime());
}

function banEnd(ban: GameBan, now: Date): Date | null {
	return ban.minutes
		? new Date(
				banStart(ban, now) +
					Math.min(ban.minutes, STAFF_BAN_MAX_MINUTES) * 60_000
			)
		: null;
}

function banReason(reason: string | undefined): string {
	return (
		(reason ?? "").replace(/\s+/g, " ").trim().slice(0, STAFF_REASON_MAX) ||
		"Banned in game"
	);
}

export function registerStaffGameBanRoutes(app: Hono<AppEnv>): void {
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
					"A ban names an action and a Steam ID or an IP"
				);
				if (ban.server !== undefined && !gameServers.isKnown(ban.server)) {
					return yield* refuse(403, "Unknown server", GAME);
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				const expiresAt = banEnd(ban, now);
				const steamId = ban.steamId64 ?? null;
				const ip = ban.ip ?? null;
				const done = yield* database
					.run(async (db) => {
						if (ban.action === "add-ip") {
							return steamId && ip
								? await addStaffIp(
										db,
										steamId,
										ip,
										now,
										ban.server ? `, seen on ${ban.server}` : ""
									)
								: false;
						}
						const verb = ban.stac ? "made" : "typed";
						const change: StaffChange = {
							actor: ban.stac
								? STAC_ACTOR
								: await gameActor(db, ban.bySteamId64),
							from: "game",
							key: ban.key,
							now,
							where: ban.server ? `, ${verb} on ${ban.server}` : "",
						};
						if (ban.action === "unban") {
							const lifted = steamId
								? await unbanStaff(db, steamId, change)
								: false;
							return (
								(ip ? await unbanStaffIp(db, ip, change) : false) || lifted
							);
						}
						// A short ban that ran out while the site was away.
						if (expiresAt && expiresAt.getTime() <= now.getTime()) {
							return false;
						}
						return await banStaff(
							db,
							{
								expiresAt,
								ip,
								name: ban.name,
								reason: ban.stac ? STAFF_STAC_REASON : banReason(ban.reason),
								servers: [STAFF_ALL_SERVERS],
								stac: ban.stac ? readStacReason(ban.reason ?? "") : undefined,
								steamId,
							},
							change
						);
					})
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ done }, 200, GAME);
			})
		)
	);
}
