import {
	DEFAULT_PROFILE,
	QUEUE_ENTRY_ID_PATTERN,
	QUEUE_MAX_ENTRIES,
	receivedPing,
	SERVER_REGION_IDS,
	type ServerRegionId,
	TF_CLASS_IDS,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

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
import { PARTY_CODE_PATTERN } from "../party-rules";
import { mayPlay } from "../play-gate";
import { Parties, type PartyPlayer } from "../services/party";
import { steamAvatar } from "../steam-friends";
import { requireSteamId } from "../steam-required";
import { requireOwnSite } from "./queue";

const PRIVATE = { "Cache-Control": "private, no-store" } as const;
const UNAVAILABLE = "Parties are not available right now";

const steamIdSchema = z.string().regex(/^[0-9]{17}$/);
const partyIdSchema = z.uuid();
const emptySchema = z.object({}).strict();
const memberSchema = z.object({ steamId: steamIdSchema }).strict();
const declineSchema = z.object({ partyId: partyIdSchema }).strict();
const classSchema = z.object({ playerClass: z.enum(TF_CLASS_IDS) }).strict();
const joinSchema = z.union([
	z.object({ partyId: partyIdSchema }).strict(),
	// A Steam friend's party, from the friends list (their leader's mode).
	z.object({ friend: steamIdSchema }).strict(),
	z
		.object({
			// A code typed by hand may come in lower case or with spaces.
			code: z
				.string()
				.max(32)
				.transform((value) => value.replace(/[\s-]/g, "").toUpperCase())
				.pipe(z.string().regex(PARTY_CODE_PATTERN)),
		})
		.strict(),
]);
/**
 * A playlist entry id of any playlist, for example
 * `missions:mvm_decoy_advanced.pop` (game-data party-queue-rules.ts).
 */
const entryIdSchema = z.string().regex(QUEUE_ENTRY_ID_PATTERN);
const selectionSchema = z
	.object({
		entryIds: z.array(entryIdSchema).max(QUEUE_MAX_ENTRIES),
		// "Join a game in progress" (short-handed.ts). Optional: on by default.
		// Each player's own ping limit is a matchmaking setting, not a pick.
		joinInProgress: z.boolean().optional(),
		pick: z.enum(["chosen", "uncompleted"]),
	})
	.strict();
/**
 * A browser's ping to each matchmaking region: known regions only, null for
 * a region that did not answer. A number is rounded to whole ms; one out of
 * range counts as unknown (null) instead of refusing the queue start.
 */
const pingsSchema = z.partialRecord(
	z.enum(SERVER_REGION_IDS as unknown as [ServerRegionId, ...ServerRegionId[]]),
	z.number().nullable().transform(receivedPing)
);
/** The leader's answer to a friend who asked to join. */
const requestSchema = z
	.object({ accept: z.boolean(), steamId: steamIdSchema })
	.strict();
/** A mission suggested to the leader (`want`), or taken back. */
const wantSchema = z
	.object({ entryId: entryIdSchema, want: z.boolean() })
	.strict();
const pingReportSchema = z.object({ pings: pingsSchema }).strict();
// An older site sends {} to start the queue: pings are optional.
const queueStartSchema = z.object({ pings: pingsSchema.optional() }).strict();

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

	change("/api/renown/party/create", emptySchema, (parties, player) =>
		parties.create(player)
	);
	change("/api/renown/party/invite", memberSchema, (parties, player, body) =>
		parties.invite(player, body.steamId)
	);
	change("/api/renown/party/join", joinSchema, (parties, player, body) =>
		parties.join(player, body)
	);
	change("/api/renown/party/decline", declineSchema, (parties, player, body) =>
		parties.decline(player, body.partyId)
	);
	change("/api/renown/party/request", requestSchema, (parties, player, body) =>
		parties.answerRequest(player, body.steamId, body.accept)
	);
	change("/api/renown/party/leave", emptySchema, (parties, player) =>
		parties.leave(player)
	);
	change("/api/renown/party/kick", memberSchema, (parties, player, body) =>
		parties.kick(player, body.steamId)
	);
	change("/api/renown/party/promote", memberSchema, (parties, player, body) =>
		parties.promote(player, body.steamId)
	);
	change("/api/renown/party/want", wantSchema, (parties, player, body) =>
		parties.want(player, body.entryId, body.want)
	);
	change(
		"/api/renown/party/selection",
		selectionSchema,
		(parties, player, body) => parties.select(player, body)
	);
	// The class the player shows as in the squad lineup. Not a party change:
	// a player on their own sets it too.
	change("/api/renown/party/class", classSchema, (parties, player, body) =>
		parties.pickClass(player, body.playerClass)
	);
	change("/api/renown/party/queue", queueStartSchema, (parties, player, body) =>
		parties.startQueue(player, body.pings ?? null)
	);
	// The player's live ping to each region, every 30 seconds while the site
	// is open on a party or the queue. Shared with the party only.
	change("/api/renown/party/ping", pingReportSchema, (parties, player, body) =>
		parties.notePings(player, body.pings)
	);
	change("/api/renown/party/queue/leave", emptySchema, (parties, player) =>
		parties.stopQueue(player)
	);
}
