import { isFreelanceToken } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { inventoryFromProgress } from "../domain";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireSession,
	route,
} from "../http";
import { latestServerProgress } from "../progress-reads";
import { Database } from "../services/database";
import { requireSteamId } from "../steam-required";
import { claimTokenGrant, readTokenClaims } from "../token-grants";
import { PRIVATE } from "./portal-headers";
import { requireOwnSite } from "./queue";

// Freelance tokens a merc may pick in the backpack (token-grants.ts):
//
//   GET  /api/renown/token-claims   { claims: [{ id }] }: the claims that wait
//   POST /api/renown/token-claims   { claimId, token }: picks the token
//
// A claim answers { claimId, token, tokens }: the token the merc got, and all
// they hold now. Sent again it answers the same: the first pick counts. 400
// not a Freelance token, 404 no such claim for this merc. Signed out: 401.

const UNAVAILABLE = "Your token cannot be claimed right now";
const SITE_ONLY = "Tokens are claimed on Renown only";

const claimSchema = z.object({
	claimId: z.string().min(1).max(64),
	token: z.string().refine(isFreelanceToken),
});

export function registerTokenGrantRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/token-claims",
		route(
			Effect.fn("GET /api/renown/token-claims")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c, PRIVATE);
				const steamId = yield* requireSteamId(
					session.user.id,
					"backpack",
					PRIVATE
				);
				const waiting = yield* database
					.run((db) => readTokenClaims(db, steamId))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ claims: waiting.map((id) => ({ id })) }, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/token-claims",
		route(
			Effect.fn("POST /api/renown/token-claims")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, SITE_ONLY);
				const session = yield* requireSession(c, PRIVATE);
				const { claimId, token } = yield* decode(
					claimSchema,
					yield* jsonBody(c),
					400,
					"Pick one Freelance token"
				);
				const steamId = yield* requireSteamId(
					session.user.id,
					"backpack",
					PRIVATE
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				const picked = yield* database
					.run((db) => claimTokenGrant(db, steamId, claimId, token, now))
					.pipe(orUnavailable(UNAVAILABLE));
				if (!picked) {
					return yield* refuse(404, "You have no token to claim", PRIVATE);
				}
				const { tokens } = inventoryFromProgress(
					yield* database
						.run((db) => latestServerProgress(db, steamId))
						.pipe(orUnavailable(UNAVAILABLE))
				);
				return c.json({ claimId, token: picked, tokens }, 200, PRIVATE);
			})
		)
	);
}
