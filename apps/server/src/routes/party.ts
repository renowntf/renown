import { DEFAULT_PROFILE } from "@renown/game-data";
import { Effect } from "effect";
import type { Hono } from "hono";
import type { z } from "zod";

import {
	type AppContext,
	type AppEnv,
	jsonBody,
	orUnavailable,
	requireJson,
	requireSession,
	route,
} from "../http";
import { decodePartyRequest } from "../party-request-check";
import {
	emptyPartyRequestSchema,
	partyClassSchema,
	partyDeclineSchema,
	partyJoinSchema,
	partyKickSchema,
	partyMemberSchema,
	partyPingReportSchema,
	partyQueueStartSchema,
	partyReadySchema,
	partyRequestAnswerSchema,
	partySelectionSchema,
	partyWantSchema,
} from "../party-schemas";
import { mayPlay } from "../play-gate";
import { Parties, type PartyPlayer } from "../services/party";
import { Queue } from "../services/queue";
import { steamAvatar } from "../steam-avatar";
import { requireSteamId } from "../steam-required";
import { requireOwnSite } from "./queue";

const PRIVATE = { "Cache-Control": "private, no-store" } as const;
const UNAVAILABLE = "Parties are not available right now";

/**
 * The signed-in player behind a party request. A party is for joining a
 * game server together, and game servers know players by Steam ID, so an
 * account without one cannot be in a party.
 *
 * A party can form before the servers open. Only the queue waits for that.
 */
const requirePlayer = Effect.fnUntraced(function* (c: AppContext) {
	yield* requireOwnSite(c, "Parties take requests from Renown only");
	const session = yield* requireSession(c, PRIVATE);
	const steamId = yield* requireSteamId(session.user.id, "party", PRIVATE, {
		steam64: true,
	});
	return {
		displayName:
			(session.user.name ?? "").trim().slice(0, 64) ||
			DEFAULT_PROFILE.displayName,
		// Other players see this picture, so only one of Steam's is passed on.
		image: steamAvatar(session.user.image),
		mayQueue: mayPlay(session),
		steamId,
		userId: session.user.id,
	} satisfies PartyPlayer;
});

/** Parties, their queue and the Steam friends a player can invite. */
export function registerPartyRoutes(app: Hono<AppEnv>): void {
	// The player's party, invites and queue. Asking keeps the player's place
	// in the party and the queue alive, so the browser asks every few seconds.
	// `?idle=1` says nobody used the site for a while: a leader who stays idle
	// hands the lead on (party-lead.ts).
	app.get(
		"/api/renown/party",
		route(
			Effect.fn("GET /api/renown/party")(function* (c) {
				const parties = yield* Parties;
				const player = yield* requirePlayer(c);
				return c.json(
					yield* parties
						.status(player, { idle: c.req.query("idle") === "1" })
						.pipe(orUnavailable(UNAVAILABLE)),
					200,
					PRIVATE
				);
			})
		)
	);

	// The player's Steam friends. Steam is asked for the signed-in player
	// only, and the list goes to nobody else.
	app.get(
		"/api/renown/friends",
		route(
			Effect.fn("GET /api/renown/friends")(function* (c) {
				const parties = yield* Parties;
				const player = yield* requirePlayer(c);
				return c.json(
					yield* parties
						.friends(player)
						.pipe(orUnavailable("Steam friends are not available right now")),
					200,
					PRIVATE
				);
			})
		)
	);

	/**
	 * A change to the player's party. Every one takes a JSON body: a JSON
	 * request cannot be sent from another site without the browser asking
	 * this API first, so no other site can act for a player.
	 */
	const change = <Schema extends z.ZodType>(
		path: string,
		schema: Schema,
		run: (
			parties: Parties["Service"],
			player: PartyPlayer,
			body: z.output<Schema>
		) => ReturnType<Parties["Service"]["create"]>
	) =>
		app.post(
			path,
			route(
				Effect.fn(`POST ${path}`)(function* (c) {
					const parties = yield* Parties;
					const player = yield* requirePlayer(c);
					yield* requireJson(c, "Party request must be JSON");
					const body = yield* decodePartyRequest(
						path,
						schema,
						yield* jsonBody(c)
					);
					return c.json(
						yield* run(parties, player, body).pipe(orUnavailable(UNAVAILABLE)),
						200,
						PRIVATE
					);
				})
			)
		);

	change(
		"/api/renown/party/create",
		emptyPartyRequestSchema,
		(parties, player) => parties.create(player)
	);
	change(
		"/api/renown/party/invite",
		partyMemberSchema,
		(parties, player, body) => parties.invite(player, body.steamId)
	);
	change("/api/renown/party/join", partyJoinSchema, (parties, player, body) =>
		parties.join(player, body)
	);
	change(
		"/api/renown/party/decline",
		partyDeclineSchema,
		(parties, player, body) => parties.decline(player, body.partyId)
	);
	change(
		"/api/renown/party/request",
		partyRequestAnswerSchema,
		(parties, player, body) =>
			parties.answerRequest(player, body.steamId, body.accept)
	);
	change(
		"/api/renown/party/leave",
		emptyPartyRequestSchema,
		(parties, player) => parties.leave(player)
	);
	change("/api/renown/party/kick", partyKickSchema, (parties, player, body) =>
		parties.kick(player, body.steamId, body.invite === true)
	);
	change(
		"/api/renown/party/promote",
		partyMemberSchema,
		(parties, player, body) => parties.promote(player, body.steamId)
	);
	change("/api/renown/party/want", partyWantSchema, (parties, player, body) =>
		parties.want(player, body.entryId, body.want)
	);
	change(
		"/api/renown/party/selection",
		partySelectionSchema,
		(parties, player, body) => parties.select(player, body)
	);
	// The class the player shows as in the squad lineup. Not a party change:
	// a player on their own sets it too.
	change("/api/renown/party/class", partyClassSchema, (parties, player, body) =>
		parties.pickClass(player, body.playerClass)
	);
	// Every member readies up before the leader can start the queue.
	change("/api/renown/party/ready", partyReadySchema, (parties, player, body) =>
		parties.ready(player, body.ready)
	);
	change(
		"/api/renown/party/queue",
		partyQueueStartSchema,
		(parties, player, body) => parties.startQueue(player, body.pings ?? null)
	);
	// The player's live ping to each region, every 30 seconds while the site
	// is open on a party or the queue. Shared with the party only.
	change(
		"/api/renown/party/ping",
		partyPingReportSchema,
		(parties, player, body) => parties.notePings(player, body.pings)
	);
	// The leader stops the queue for the party; a member leaves it alone.
	change(
		"/api/renown/party/queue/leave",
		emptyPartyRequestSchema,
		(parties, player) => parties.stopQueue(player)
	);

	// The player's page is closing while their party is in the queue: the
	// party does not wait for them (matchmaking-line.ts). Not a change, as
	// that answers the party and so counts as the player being here.
	app.post(
		"/api/renown/party/closed",
		route(
			Effect.fn("POST /api/renown/party/closed")(function* (c) {
				const queue = yield* Queue;
				const player = yield* requirePlayer(c);
				yield* requireJson(c, "Party request must be JSON");
				yield* decodePartyRequest(
					"/api/renown/party/closed",
					emptyPartyRequestSchema,
					yield* jsonBody(c)
				);
				yield* queue.closed(player.steamId).pipe(orUnavailable(UNAVAILABLE));
				return c.json({ ok: true }, 200, PRIVATE);
			})
		)
	);
}
