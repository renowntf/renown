import {
	isPartnerTaunt,
	isTauntId,
	isTouchTaunt,
	PARTY_TAUNT_EVENT,
	PARTY_TAUNT_JOIN_MS,
	type PartyTauntEvent,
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
import { mercHasTaunt } from "../taunt-store";
import { createLimiter } from "../trace/trace-limits";
import { requireOwnSite } from "./queue";

// A member's taunt in the squad lineup (game-data party-taunt.ts): passed on
// to the party's topic and forgotten. A merc plays only a taunt they have; to
// join a partner taunt, as in TF2, only the one who started it needs it. So
// the last partner taunt of each merc is remembered for as long as it can be
// joined. One where the two touch (the High Five) takes one partner.

const PRIVATE = { "Cache-Control": "private, no-store" } as const;
const UNAVAILABLE = "Parties are not available right now";
/** The most started partner taunts remembered at once. */
const STARTED = 5000;

const tauntSchema = z
	.object({
		tauntId: z.string().max(60).refine(isTauntId),
		with: z
			.string()
			.regex(/^\d{17}$/)
			.optional(),
	})
	.strict();

const limiter = createLimiter(10, 10_000);
const started = new Map<
	string,
	{ at: number; partyId: string; tauntId: string }
>();

/** Forgets every rate and started taunt: for the tests. */
export function forgetPartyTaunts(): void {
	limiter.clear();
	started.clear();
}

export function registerPartyTauntRoute(app: Hono<AppEnv>): void {
	app.post(
		"/api/renown/party/taunt",
		route(
			Effect.fn("POST /api/renown/party/taunt")(function* (c) {
				yield* requireOwnSite(c, "Parties take requests from Renown only");
				const session = yield* requireSession(c, PRIVATE);
				yield* requireJson(c, "A taunt must be JSON");
				const { tauntId, with: partner } = yield* decode(
					tauntSchema,
					yield* jsonBody(c),
					400,
					"No such taunt"
				);
				const steamId = yield* requireSteamId(
					session.user.id,
					"party",
					PRIVATE
				);
				const now = yield* Clock.currentTimeMillis;
				if (!limiter.allow(steamId, now)) {
					return yield* refuse(429, "Too many taunts. Wait a moment.", {
						...PRIVATE,
						"Retry-After": "10",
					});
				}
				const database = yield* Database;
				const seat = yield* database
					.run((db) => findPartySeat(db, steamId, new Date(now)))
					.pipe(orUnavailable(UNAVAILABLE));
				if (!seat) {
					return yield* refuse(409, "You are not in a party", PRIVATE);
				}
				const { partyId } = seat;
				if (partner) {
					const theirSeat = yield* database
						.run((db) => findPartySeat(db, partner, new Date(now)))
						.pipe(orUnavailable(UNAVAILABLE));
					// Read after the wait: another merc may have joined meanwhile.
					const theirs = started.get(partner);
					if (
						partner === steamId ||
						theirSeat?.partyId !== partyId ||
						theirs?.partyId !== partyId ||
						theirs.tauntId !== tauntId ||
						now - theirs.at > PARTY_TAUNT_JOIN_MS
					) {
						return yield* refuse(409, "That taunt is over", PRIVATE);
					}
					if (isTouchTaunt(tauntId)) {
						started.delete(partner);
					}
				} else {
					const has = yield* database
						.run((db) => mercHasTaunt(db, steamId, tauntId))
						.pipe(orUnavailable(UNAVAILABLE));
					if (!has) {
						return yield* refuse(403, "You do not have that taunt", PRIVATE);
					}
					started.delete(steamId);
					if (isPartnerTaunt(tauntId)) {
						if (started.size >= STARTED) {
							started.clear();
						}
						started.set(steamId, { at: now, partyId, tauntId });
					}
				}
				passEvent(`party:${partyId}`, PARTY_TAUNT_EVENT, {
					steamId,
					tauntId,
					...(partner ? { with: partner } : {}),
				} satisfies PartyTauntEvent);
				return c.json({ ok: true }, 200, PRIVATE);
			})
		)
	);
}
