import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import {
	castCommunityVote,
	readCommunityGoals,
} from "../community-goals-store";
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
import { Auth } from "../services/auth";
import { Database } from "../services/database";
import { requireSteamId } from "../steam-required";
import { findSteamIdForUser, readRenownConfig } from "../store";
import { requireOwnSite } from "./queue";

// Community goals (see community-goals-store.ts and game-data
// community-goals.ts). The site's reader is
// apps/web/src/components/community/use-community-goals.ts.
//
//   GET  /api/renown/community-goals           the season goal and the
//        weekly goal: { goals: [{ definition, state, top, contributors, me }] }.
//        Anyone may read it; `me` is the signed-in merc's own damage, rank
//        and vote, null for a guest or an account without Steam, which also
//        gets `needsSteam: true` beside the goals. The definition comes
//        without its seed and bulletin pool, so unannounced Crit Hours and
//        bulletins stay hidden until they start (publicCommunityGoal).
//   POST /api/renown/community-goals/:id/vote  { optionId } for this week.
//        Signed in with Steam, while voting is open, one of this week's two
//        options. One vote per merc and week; voting again while it is open
//        changes it. Answers the goal, as one entry of the GET.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const PUBLIC = {
	"Cache-Control": "public, max-age=15, stale-while-revalidate=60",
	Vary: "Cookie",
};
const UNAVAILABLE = "Community contracts are not available right now";

const goalIdSchema = z.string().regex(/^[a-z0-9_-]{1,96}$/);
const voteSchema = z
	.object({ optionId: z.string().regex(/^[a-z0-9_-]{1,64}$/) })
	.strict();

export function registerCommunityGoalRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/community-goals",
		route(
			Effect.fn("GET /api/renown/community-goals")(function* (c) {
				const database = yield* Database;
				const auth = yield* Auth;
				const session = yield* auth.session(c.req.raw.headers);
				const steamId = session
					? yield* findSteamIdForUser(session.user.id)
					: undefined;
				const config = yield* readRenownConfig;
				const now = new Date(yield* Clock.currentTimeMillis);
				const answer = yield* database
					.run((db) => readCommunityGoals(db, config, steamId ?? null, now))
					.pipe(orUnavailable(UNAVAILABLE));
				if (session && !steamId) {
					return c.json({ ...answer, needsSteam: true }, 200, PRIVATE);
				}
				return c.json(answer, 200, session ? PRIVATE : PUBLIC);
			})
		)
	);

	app.post(
		"/api/renown/community-goals/:id/vote",
		route(
			Effect.fn("POST /api/renown/community-goals/:id/vote")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, "Votes come from Renown only");
				const session = yield* requireSession(c, PRIVATE);
				yield* requireJson(c, "A vote must be JSON");
				const goalId = yield* decode(
					goalIdSchema,
					c.req.param("id"),
					400,
					"Invalid community goal"
				);
				const vote = yield* decode(
					voteSchema,
					yield* jsonBody(c),
					400,
					"Invalid vote"
				);
				const steamId = yield* requireSteamId(session.user.id, "vote", PRIVATE);
				const config = yield* readRenownConfig;
				const now = new Date(yield* Clock.currentTimeMillis);
				const answer = yield* database
					.run((db) =>
						castCommunityVote(db, config, steamId, goalId, vote.optionId, now)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				if ("error" in answer) {
					return yield* refuse(answer.status, answer.error, PRIVATE);
				}
				return c.json(answer, 200, PRIVATE);
			})
		)
	);
}
