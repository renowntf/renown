import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import {
	readRotation,
	rerollRotationContract,
} from "../contract-rotation-store";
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
import { findSteamIdForUser } from "../store";
import { requireOwnSite } from "./queue";

// Daily orders and weekly operations (see contract-rotation-store.ts and
// game-data contract-rotation.ts). The site's reader is
// apps/web/src/components/use-contract-rotation.ts.
//
//   GET  /api/renown/contracts/rotation   today's orders and this week's
//        operations, ContractRotationAnswer. Anyone may read it; a merc
//        signed in with Steam also gets their progress, finish times, the
//        weekly star and their rerolls.
//   POST /api/renown/contracts/reroll     { contractId }. Swaps one open
//        contract of the current period, ContractRerollAnswer. 409 when it
//        is finished, was rerolled already, or no reroll is left. Sent again
//        for a contract already swapped, it answers the same swap.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const PUBLIC = {
	"Cache-Control": "public, max-age=30, stale-while-revalidate=60",
	Vary: "Cookie",
};
const UNAVAILABLE = "Daily orders are not available right now";

const rerollSchema = z
	.object({ contractId: z.string().regex(/^[a-z0-9-]{1,96}$/) })
	.strict();

export function registerContractRotationRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/contracts/rotation",
		route(
			Effect.fn("GET /api/renown/contracts/rotation")(function* (c) {
				const database = yield* Database;
				const auth = yield* Auth;
				const session = yield* auth.session(c.req.raw.headers);
				const steamId = session
					? yield* findSteamIdForUser(session.user.id)
					: undefined;
				const now = new Date(yield* Clock.currentTimeMillis);
				const answer = yield* database
					.run((db) => readRotation(db, steamId ?? null, now))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(answer, 200, session ? PRIVATE : PUBLIC);
			})
		)
	);

	app.post(
		"/api/renown/contracts/reroll",
		route(
			Effect.fn("POST /api/renown/contracts/reroll")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, "Rerolls come from Renown only");
				const session = yield* requireSession(c, PRIVATE);
				yield* requireJson(c, "A reroll must be JSON");
				const body = yield* decode(
					rerollSchema,
					yield* jsonBody(c),
					400,
					"Say which order to reroll."
				);
				const steamId = yield* findSteamIdForUser(session.user.id);
				if (!steamId) {
					return yield* refuse(409, "Sign in with Steam to reroll", PRIVATE);
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				const answer = yield* database
					.run((db) =>
						rerollRotationContract(db, steamId, body.contractId, now)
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
