import { DEFAULT_PROFILE } from "@renown/game-data";
import { Effect } from "effect";
import type { Hono } from "hono";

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
	requireAdmin,
	requireJson,
	requireSession,
	route,
} from "../http";
import { mayPlay } from "../play-gate";
import { Auth } from "../services/auth";
import { findSteamIdForUser } from "../store";
import { requireOwnSite } from "./queue";

const PRIVATE = { "Cache-Control": "private, no-store" } as const;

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

	// Who enlisted, for the admin page. `?format=csv` answers with the list a
	// launch notice goes to: only the recruits who left an address.
	app.get(
		"/api/renown/admin/enlistments",
		route(
			Effect.fn("GET /api/renown/admin/enlistments")(function* (c) {
				yield* requireAdmin(c);
				if (c.req.query("format") === "csv") {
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
