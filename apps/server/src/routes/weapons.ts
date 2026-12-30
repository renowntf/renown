import {
	effectiveTunables,
	WEAPON_COUNTERS,
	type WeaponCounter,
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
	requireSession,
	route,
} from "../http";
import { Database } from "../services/database";
import { findSteamIdForUser, readRenownConfig } from "../store";
import {
	emptyWeaponMastery,
	publicWeaponMastery,
	readWeaponMastery,
	recordWeaponReport,
} from "../weapon-mastery-store";
import { refuseWorkshopReport } from "../workshop-run-guard";

// Weapon mastery: the game server reports what each merc did with each
// weapon since its last report, and the site reads the ranks. The rules are
// in `@renown/game-data` (weapon-mastery.ts). A rank a report earns comes
// back in the answer once, for the game server to pay and announce.

const NO_STORE = { "Cache-Control": "no-store" } as const;
const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const PUBLIC = {
	"Cache-Control": "public, max-age=15, stale-while-revalidate=60",
};

const UNAVAILABLE = "Weapon mastery is not available right now";

/** Most mercs one report carries: a full server. */
const REPORT_MAX_PLAYERS = 32;
/**
 * Most weapon entries one merc's part may list, before variants are folded
 * and the list is cut to `WEAPON_REPORT_MAX_WEAPONS`.
 */
const REPORT_MAX_ENTRIES = 64;

const steamIdSchema = z.string().regex(/^[0-9]{17}$/);

// Counts are cleaned by the rules (clampWeaponCounts): a negative or broken
// number counts as 0, a large one is cut to the cap, unknown keys are dropped.
const counterSchemas = Object.fromEntries(
	WEAPON_COUNTERS.map((counter) => [counter, z.number().optional()])
) as Record<WeaponCounter, z.ZodOptional<z.ZodNumber>>;

const weaponSchema = z.object({
	defindex: z.number().int().min(0).max(1_000_000),
	...counterSchemas,
});

const reportSchema = z
	.object({
		// How many counters the game server knows (WEAPON_JOB_COUNTERS).
		counters: z.number().int().min(0).max(1000).optional(),
		players: z
			.array(
				z
					.object({
						steamId: steamIdSchema,
						weapons: z.array(weaponSchema).max(REPORT_MAX_ENTRIES),
					})
					.strict()
			)
			.max(REPORT_MAX_PLAYERS),
		reportId: z.string().regex(/^[A-Za-z0-9_.:-]{1,64}$/),
		serverId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
	})
	.strict();

export function registerWeaponRoutes(app: Hono<AppEnv>): void {
	// A game server reports what each merc did with each weapon since its
	// last accepted report.
	app.post(
		"/api/renown/server-weapons",
		route(
			Effect.fn("POST /api/renown/server-weapons")(function* (c) {
				const database = yield* Database;
				const gameServers = yield* requireGameServer(
					c,
					"Weapon mastery endpoint is not configured"
				);
				yield* requireJson(c, "Weapon report must be JSON");
				const report = yield* decode(
					reportSchema,
					yield* jsonBody(c),
					400,
					"Invalid weapon report"
				);
				if (!gameServers.isKnown(report.serverId)) {
					return yield* refuse(403, "Unknown sync server");
				}
				yield* refuseWorkshopReport(
					report.serverId,
					null,
					"Could not store the weapon report"
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				const values = effectiveTunables(yield* readRenownConfig);
				const news = yield* database
					.run((db) => recordWeaponReport(db, report, now, values))
					.pipe(orUnavailable("Could not store the weapon report"));
				return c.json({ news, ok: true }, 200, NO_STORE);
			})
		)
	);

	// The signed-in merc's own weapon mastery, with the counts.
	app.get(
		"/api/renown/weapons",
		route(
			Effect.fn("GET /api/renown/weapons")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c, PRIVATE);
				const steamId = yield* findSteamIdForUser(session.user.id);
				if (!steamId) {
					return c.json(emptyWeaponMastery(), 200, PRIVATE);
				}
				const values = effectiveTunables(yield* readRenownConfig);
				const answer = yield* database
					.run((db) => readWeaponMastery(db, steamId, values))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(answer, 200, PRIVATE);
			})
		)
	);

	// Any merc's ranks and titles, without the counts.
	app.get(
		"/api/renown/weapons/player/:steamId",
		route(
			Effect.fn("GET /api/renown/weapons/player/:steamId")(function* (c) {
				const database = yield* Database;
				const steamId = yield* decode(
					steamIdSchema,
					c.req.param("steamId"),
					400,
					"Invalid Steam ID"
				);
				const values = effectiveTunables(yield* readRenownConfig);
				const answer = yield* database
					.run((db) => readWeaponMastery(db, steamId, values))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(publicWeaponMastery(answer), 200, PUBLIC);
			})
		)
	);
}
