import {
	CROWD_RATING_VALUES,
	type CrowdRatingKind,
	crowdRatingKey,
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
	requireJson,
	requireSession,
	route,
} from "../http";
import { Database } from "../services/database";
import {
	createSiteRatingIndexes,
	readMyRatings,
	saveSiteRating,
} from "../site-ratings-store";
import { findSteamIdForUser } from "../store";
import { requireOwnSite } from "./queue";

// Rating missions and maps from the site (see site-ratings-store.ts). The
// site's reader is apps/web/src/components/use-my-rating.ts.
//
//   PUT /api/renown/ratings/missions/:mission  { rating }  a mission's rating
//       key (its popfile, as the game writes it). Signed in with Steam, from
//       Renown, and only with a reported run on that mission.
//   PUT /api/renown/ratings/maps/:map          { rating }  the map itself,
//       with a reported run on any mission of it.
//       Both answer { id, kind, rating, ratedAt }. One vote per merc and
//       mission or map; voting again replaces it.
//   GET /api/renown/ratings/mine?mission=&map=&runId=  the merc's own rating
//       of each, whether they played it, and where the rating came from
//       ("site", "game" or null). With runId, the in-game answer for that run
//       when it is newer than the site vote (the end screen of that run).

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const UNAVAILABLE = "Ratings are not available right now";

/** Votes one merc may cast per window, as other session writes. */
const VOTE_LIMIT = 30;
const VOTE_WINDOW_MS = 60_000;
/** The limiter forgets everyone once it holds this many mercs. */
const VOTE_MEMORY = 10_000;

const missionKeySchema = z.string().regex(/^[a-z0-9_-]{1,96}$/);
const mapKeySchema = z.string().regex(/^[a-z0-9_]{1,64}$/);
const voteSchema = z.object({ rating: z.enum(CROWD_RATING_VALUES) }).strict();
const mineSchema = z.object({
	map: mapKeySchema.optional(),
	mission: missionKeySchema.optional(),
	runId: z
		.string()
		.regex(/^[A-Za-z0-9_-]{1,96}$/)
		.optional(),
});

const votesBy = new Map<string, number[]>();

/** Counts one vote. False when the merc voted too often lately. */
function allowVote(steamId: string, now: number): boolean {
	const recent = (votesBy.get(steamId) ?? []).filter(
		(at) => now - at < VOTE_WINDOW_MS
	);
	if (recent.length >= VOTE_LIMIT) {
		return false;
	}
	if (votesBy.size >= VOTE_MEMORY) {
		votesBy.clear();
	}
	votesBy.set(steamId, [...recent, now]);
	return true;
}

/** Forgets the limiter (tests). */
export function clearSiteRatingLimiter(): void {
	votesBy.clear();
}

function registerVote(
	app: Hono<AppEnv>,
	kind: CrowdRatingKind,
	param: "map" | "mission"
): void {
	const path = `/api/renown/ratings/${kind}/:${param}`;
	app.put(
		path,
		route(
			Effect.fn(`PUT ${path}`)(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, "Ratings come from Renown only");
				const session = yield* requireSession(c, PRIVATE);
				yield* requireJson(c, "A rating must be JSON");
				const target = yield* decode(
					kind === "maps" ? mapKeySchema : missionKeySchema,
					c.req.param(param),
					400,
					kind === "maps" ? "Invalid map" : "Invalid mission"
				);
				const { rating } = yield* decode(
					voteSchema,
					yield* jsonBody(c),
					400,
					"Invalid rating"
				);
				const steamId = yield* findSteamIdForUser(session.user.id);
				if (!steamId) {
					return yield* refuse(409, "Sign in with Steam to rate", PRIVATE);
				}
				const now = yield* Clock.currentTimeMillis;
				if (!allowVote(steamId, now)) {
					return yield* refuse(429, "Too many ratings. Wait a moment.", {
						...PRIVATE,
						"Retry-After": "60",
					});
				}
				const answer = yield* database
					.run((db) =>
						saveSiteRating(db, { kind, now, rating, steamId, target })
					)
					.pipe(orUnavailable(UNAVAILABLE));
				if ("error" in answer) {
					return yield* refuse(answer.status, answer.error, PRIVATE);
				}
				return c.json(answer.saved, 200, PRIVATE);
			})
		)
	);
}

export function registerSiteRatingRoutes(app: Hono<AppEnv>): void {
	registerVote(app, "missions", "mission");
	registerVote(app, "maps", "map");

	app.get(
		"/api/renown/ratings/mine",
		route(
			Effect.fn("GET /api/renown/ratings/mine")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c, PRIVATE);
				const query = yield* decode(
					mineSchema,
					{
						map: c.req.query("map") || undefined,
						mission: c.req.query("mission") || undefined,
						runId: c.req.query("runId") || undefined,
					},
					400,
					"Invalid rating query"
				);
				const steamId = (yield* findSteamIdForUser(session.user.id)) ?? null;
				const answer = yield* database
					.run((db) =>
						readMyRatings(db, steamId, {
							map: query.map ?? null,
							mission: query.mission ?? null,
							// Written the way the game writes it in a rating.
							runId: query.runId ? crowdRatingKey(query.runId) : null,
						})
					)
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(answer, 200, PRIVATE);
			})
		)
	);
}

/** Indexes for the site votes, created in the background at start. */
export const ensureSiteRatingIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database.run(createSiteRatingIndexes).pipe(
		Effect.tapError(() =>
			Effect.logWarning("Renown could not create the site rating indexes")
		),
		Effect.orElseSucceed(() => undefined)
	);
});
