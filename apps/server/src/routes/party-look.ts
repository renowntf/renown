import {
	PARTY_LOOK_EVENT,
	PARTY_LOOK_PITCH,
	PARTY_LOOK_YAW,
	type PartyLookEvent,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { findPartySeat } from "../chat/party-chat";
import { passEvent } from "../events";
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
import { requireSteamId } from "../steam-required";
import { createLimiter } from "../trace/trace-limits";
import { requireOwnSite } from "./queue";

// Where a member's merc looks in the squad lineup (game-data party-look.ts):
// passed on to the party's topic and forgotten. It comes a few times a second
// while members watch each other, so the party a merc is in is asked for
// again only every SEAT_MS, and an old look is never replayed.

const PRIVATE = { "Cache-Control": "private, no-store" } as const;
/** How long a merc's party is taken as read. */
const SEAT_MS = 5000;
/** The most mercs whose party is remembered at once. */
const SEATS = 5000;

const lookSchema = z
	.object({
		look: z
			.object({
				pitch: z.number().int().min(-PARTY_LOOK_PITCH).max(PARTY_LOOK_PITCH),
				yaw: z.number().int().min(-PARTY_LOOK_YAW).max(PARTY_LOOK_YAW),
			})
			.strict()
			.nullable(),
	})
	.strict();

/** Two tabs at full speed, and a little room. */
const limiter = createLimiter(50, 5000);
const seats = new Map<string, { at: number; partyId: string }>();

/** Forgets every remembered party and rate: for the tests. */
export function forgetPartyLooks(): void {
	limiter.clear();
	seats.clear();
}

export function registerPartyLookRoute(app: Hono<AppEnv>): void {
	app.post(
		"/api/renown/party/look",
		route(
			Effect.fn("POST /api/renown/party/look")(function* (c) {
				yield* requireOwnSite(c, "Parties take requests from Renown only");
				const session = yield* requireSession(c, PRIVATE);
				yield* requireJson(c, "A look must be JSON");
				const { look } = yield* decode(
					lookSchema,
					yield* jsonBody(c),
					400,
					"Not a look"
				);
				const steamId = yield* requireSteamId(
					session.user.id,
					"party",
					PRIVATE
				);
				const now = yield* Clock.currentTimeMillis;
				if (!limiter.allow(steamId, now)) {
					return yield* refuse(429, "Too many looks", {
						...PRIVATE,
						"Retry-After": "5",
					});
				}
				const known = seats.get(steamId);
				let partyId =
					known && now - known.at < SEAT_MS ? known.partyId : undefined;
				if (!partyId) {
					const database = yield* Database;
					const seat = yield* database
						.run((db) => findPartySeat(db, steamId, new Date(now)))
						.pipe(orUnavailable("Parties are not available right now"));
					seats.delete(steamId);
					if (!seat) {
						return yield* refuse(409, "You are not in a party", PRIVATE);
					}
					partyId = seat.partyId;
					if (seats.size >= SEATS) {
						seats.clear();
					}
					seats.set(steamId, { at: now, partyId });
				}
				passEvent(`party:${partyId}`, PARTY_LOOK_EVENT, {
					look,
					steamId,
				} satisfies PartyLookEvent);
				return c.json({ ok: true }, 200, PRIVATE);
			})
		)
	);
}