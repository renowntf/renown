import { DEFAULT_PROFILE } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { requireAdmin } from "../admin-access";
import {
	enlist,
	enlistRequestSchema,
	findEnlistment,
	publicEnlistment,
	readEnlistmentNoticeCsv,
	readEnlistmentSummary,
	readRecruitCount,
} from "../enlistment";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	requireJson,
	requireSession,
	route,
} from "../http";
import { mayPlay, playIsOpen } from "../play-gate";
import {
	CALL_UP_CODE,
	CLAIMABLE_ORDERS,
	checkIn,
	claimOrder,
	readCallUpSender,
	readEarlyRewardsOf,
	readRecruitStanding,
} from "../recruit-drive";
import { Auth } from "../services/auth";
import { Database } from "../services/database";
import { findSteamIdForUser } from "../store";
import { requireOwnSite } from "./queue";

const PRIVATE = { "Cache-Control": "private, no-store" } as const;

const driveActionSchema = z
	.object({
		action: z.enum(["check-in", ...CLAIMABLE_ORDERS]),
	})
	.strict();

const DRIVE_UNAVAILABLE = "The recruitment drive is not available right now";

/**
 * Signing up before the servers open. The website asks here whether this
 * visitor may play yet, and puts a signed-in account on the list.
 */
export function registerEnlistmentRoutes(app: Hono<AppEnv>): void {
	// Whether this visitor may play, how many have enlisted, and the visitor's
	// own enlistment. The answer depends on the session, so it is never cached.
	app.get(
		"/api/renown/enlistment",
		route(
			Effect.fn("GET /api/renown/enlistment")(function* (c) {
				const auth = yield* Auth;
				const session = yield* auth.session(c.req.raw.headers);
				const [recruits, mine] = yield* Effect.all(
					[
						readRecruitCount.pipe(Effect.orElseSucceed(() => 0)),
						session
							? findEnlistment(session.user.id).pipe(
									Effect.orElseSucceed(() => null)
								)
							: Effect.succeed(null),
					],
					{ concurrency: "unbounded" }
				);
				return c.json(
					{
						me: mine ? publicEnlistment(mine) : null,
						open: mayPlay(session),
						recruits,
					},
					200,
					PRIVATE
				);
			})
		)
	);

	// Enlists the signed-in account, or changes its region and notice address.
	// It works after play has opened too, so a late change is not an error.
	app.post(
		"/api/renown/enlistment",
		route(
			Effect.fn("POST /api/renown/enlistment")(function* (c) {
				yield* requireOwnSite(c, "Enlisting takes requests from Renown only");
				const session = yield* requireSession(c, PRIVATE);
				// A JSON request cannot be sent from another site without the
				// browser asking this API first.
				yield* requireJson(c, "Enlistment must be JSON");
				const changes = yield* decode(
					enlistRequestSchema,
					yield* jsonBody(c),
					400,
					"Invalid enlistment"
				);
				const steamId = yield* findSteamIdForUser(session.user.id);
				const stored = yield* enlist(
					{
						name: session.user.name || DEFAULT_PROFILE.displayName,
						steamId: steamId ?? null,
						userId: session.user.id,
					},
					changes
				).pipe(orUnavailable("Could not save your enlistment"));
				const recruits = yield* readRecruitCount.pipe(
					Effect.orElseSucceed(() => stored.number)
				);
				return c.json(
					{ me: publicEnlistment(stored), open: mayPlay(session), recruits },
					200,
					PRIVATE
				);
			})
		)
	);

	// The recruitment drive of the signed-in merc: check-ins, call-ups and
	// orders, and the XP they add up to. 404 when not enlisted.
	app.get(
		"/api/renown/enlistment/drive",
		route(
			Effect.fn("GET /api/renown/enlistment/drive")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c, PRIVATE);
				const enlistment = yield* findEnlistment(session.user.id).pipe(
					orUnavailable(DRIVE_UNAVAILABLE)
				);
				if (!enlistment) {
					return c.json({ error: "Enlist first" }, 404, PRIVATE);
				}
				const now = yield* Clock.currentTimeMillis;
				const drive = yield* database
					.run((db) => readRecruitStanding(db, enlistment, now))
					.pipe(orUnavailable(DRIVE_UNAVAILABLE));
				return c.json(drive, 200, PRIVATE);
			})
		)
	);

	// Reports for duty ("check-in", once per UTC day) or marks an order the
	// site saw happen ("call-up", "season-update"). Closed once the servers
	// open: the drive is what it was worth on opening day.
	app.post(
		"/api/renown/enlistment/drive",
		route(
			Effect.fn("POST /api/renown/enlistment/drive")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, "The drive takes requests from Renown only");
				const session = yield* requireSession(c, PRIVATE);
				yield* requireJson(c, "Drive reports must be JSON");
				const { action } = yield* decode(
					driveActionSchema,
					yield* jsonBody(c),
					400,
					"Invalid drive report"
				);
				if (playIsOpen()) {
					return c.json(
						{ error: "The recruitment drive closed when the servers opened" },
						409,
						PRIVATE
					);
				}
				const enlistment = yield* findEnlistment(session.user.id).pipe(
					orUnavailable(DRIVE_UNAVAILABLE)
				);
				if (!enlistment) {
					return c.json({ error: "Enlist first" }, 404, PRIVATE);
				}
				const now = yield* Clock.currentTimeMillis;
				const drive = yield* database
					.run(async (db) => {
						if (action === "check-in") {
							await checkIn(db, enlistment._id, now);
						} else {
							await claimOrder(db, enlistment._id, action, now);
						}
						return readRecruitStanding(db, enlistment, now);
					})
					.pipe(orUnavailable(DRIVE_UNAVAILABLE));
				return c.json(drive, 200, PRIVATE);
			})
		)
	);

	// Any merc's early rewards from the recruitment drive (badges, titles, the
	// poster banner, the Headhunter medal), for public profiles.
	app.get(
		"/api/renown/early-rewards/player/:steamId",
		route(
			Effect.fn("GET /api/renown/early-rewards/player/:steamId")(function* (c) {
				const database = yield* Database;
				const steamId = yield* decode(
					z.string().regex(/^[0-9]{17}$/),
					c.req.param("steamId"),
					400,
					"Invalid Steam ID"
				);
				const now = yield* Clock.currentTimeMillis;
				const rewards = yield* database
					.run((db) => readEarlyRewardsOf(db, steamId, now))
					.pipe(orUnavailable(DRIVE_UNAVAILABLE));
				return c.json({ rewards, steamId }, 200, {
					"Cache-Control": "public, max-age=60, stale-while-revalidate=300",
				});
			})
		)
	);

	// Who sent a call-up link, for its link preview ("Example Sergeant called
	// you up"): the name they enlisted under and their recruit number, nothing
	// else. 404 for a name or code nobody has.
	app.get(
		"/api/renown/call-up/:code",
		route(
			Effect.fn("GET /api/renown/call-up/:code")(function* (c) {
				const database = yield* Database;
				const code = yield* decode(
					z.string().regex(CALL_UP_CODE),
					c.req.param("code"),
					400,
					"Invalid call-up link"
				);
				const sender = yield* database
					.run((db) => readCallUpSender(db, code))
					.pipe(orUnavailable(DRIVE_UNAVAILABLE));
				const cache = {
					"Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
				};
				if (!sender) {
					return c.json({ error: "No such call-up" }, 404, cache);
				}
				return c.json(sender, 200, cache);
			})
		)
	);

	// Who enlisted, for the admin page. `?format=csv` answers with the list a
	// launch notice goes to: only the recruits who left an address.
	app.get(
		"/api/renown/admin/enlistments",
		route(
			Effect.fn("GET /api/renown/admin/enlistments")(function* (c) {
				const isExport = c.req.query("format") === "csv";
				// The list holds addresses: an export of player data.
				yield* requireAdmin(c, isExport ? "critical" : undefined);
				if (isExport) {
					const csv = yield* readEnlistmentNoticeCsv.pipe(
						orUnavailable("Could not read the enlistments")
					);
					return c.body(csv, 200, {
						...PRIVATE,
						"Content-Disposition":
							'attachment; filename="renown-enlistment-notices.csv"',
						"Content-Type": "text/csv; charset=utf-8",
					});
				}
				return c.json(
					yield* readEnlistmentSummary.pipe(
						orUnavailable("Could not read the enlistments")
					),
					200,
					PRIVATE
				);
			})
		)
	);
}
