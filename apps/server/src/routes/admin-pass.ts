import { PASS_DAYS_MAX } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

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
import { softly } from "../lib/or-default";
import { endPass, givePass } from "../pass-store";
import { hostClaim } from "../private-server-store";
import { BootstrapCache } from "../services/bootstrap-cache";
import { Database } from "../services/database";
import { accountPeople } from "../steam-account";
import { requireOwnSite } from "./queue";

// The Renown Pass of one merc, by hand (pass-store.ts). Nothing sells a Pass
// yet; an admin gives one to test what it opens. Admin only: a mod gets 403.
//
//   POST /api/renown/admin/players/:steamId/pass
//        { action: "give", days, reason? } | { action: "end", reason? }
//
// Both are kept with who, when and why, and show on the Overview and the
// staff log. Ending a Pass closes the merc's private server like the merc
// would: at once when nobody is on it, else after the run in progress.

const PRIVATE = { "Cache-Control": "private, no-store" } as const;

const steamIdSchema = z.string().regex(/^[0-9]{17}$/);
const reason = z.string().trim().max(200).default("");
const passSchema = z.discriminatedUnion("action", [
	z.object({
		action: z.literal("give"),
		days: z.number().int().min(1).max(PASS_DAYS_MAX),
		reason,
	}),
	z.object({ action: z.literal("end"), reason }),
]);

const REFUSALS = {
	changed: "Someone else changed this Pass just now. Search again.",
	held: "This merc has a Renown Pass already",
	none: "This merc has no Renown Pass to end",
} as const;

export function registerAdminPassRoutes(app: Hono<AppEnv>): void {
	app.post(
		"/api/renown/admin/players/:steamId/pass",
		route(
			Effect.fn("POST /api/renown/admin/players/:steamId/pass")(function* (c) {
				const admin = yield* requireAdmin(c, "critical");
				yield* requireOwnSite(c, "Passes change from Renown only");
				yield* requireJson(c, "Send the change as JSON");
				const steamId = yield* decode(
					steamIdSchema,
					c.req.param("steamId"),
					400,
					"Invalid Steam ID"
				);
				const change = yield* decode(
					passSchema,
					yield* jsonBody(c),
					400,
					`Give a Pass for 1 to ${PASS_DAYS_MAX} days, or end it`
				);
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const people = yield* database
					.run((db) => accountPeople(db, [steamId]))
					.pipe(orUnavailable("Could not read the account"));
				const person = people.get(steamId);
				if (!person && change.action === "give") {
					return yield* refuse(404, "No Renown account has this Steam ID");
				}
				const target = {
					name: person?.name ?? "",
					reason: change.reason,
					steamId,
				};
				const changed = yield* database
					.run((db) =>
						change.action === "give"
							? givePass(db, admin, target, change.days, now)
							: endPass(db, admin, target, now)
					)
					.pipe(orUnavailable("Could not change the Pass"));
				if (!changed.ok) {
					return yield* refuse(409, REFUSALS[changed.reason], PRIVATE);
				}
				if (change.action === "end") {
					// When this cannot run, the server's next heartbeat does it.
					yield* database
						.run((db) => hostClaim(db, steamId, now))
						.pipe(
							softly(
								"Renown could not close a private server with its Pass",
								() => null
							)
						);
					yield* (yield* BootstrapCache).invalidate;
				}
				return c.json(
					{
						pass:
							change.action === "give"
								? { until: changed.until.toISOString() }
								: null,
					},
					200,
					PRIVATE
				);
			})
		)
	);
}
