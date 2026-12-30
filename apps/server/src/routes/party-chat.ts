import { CHAT_TEXT_MAX, type PartyChatAnswer } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import {
	CHAT_PRIVATE,
	CHAT_UNAVAILABLE,
	chatBadgeRules,
	chatMercOf,
	chatRefusal,
	chatWriterOf,
} from "../chat/chat-merc";
import {
	findPartySeat,
	postPartyChatLine,
	readPartyChatPage,
} from "../chat/party-chat";
import {
	type AppEnv,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	route,
} from "../http";
import { clientIp } from "../lib/client-ip";
import { Database } from "../services/database";
import { chatLineIdSchema } from "./chat";
import { registerPartyLookRoute } from "./party-look";
import { registerPartyTauntRoute } from "./party-taunt";
import { requireOwnSite } from "./queue";

// The party chat (game-data party-chat.ts): only the mercs of one party read
// and write it. A new line goes to the party's topic `party:<partyId>` of the
// event stream, which only its members may follow. Both routes answer for the
// party the merc is in now, so leaving a party leaves its chat at once.

const OWN_SITE = "Chat takes requests from Renown only";
const NO_PARTY = "You are not in a party";

const postSchema = z
	.object({
		// Colour codes and control characters are cut before it is measured.
		text: z.string().max(CHAT_TEXT_MAX * 4),
	})
	.strict();

export function registerPartyChatRoutes(app: Hono<AppEnv>): void {
	// The party's other live thing: where each member's merc looks.
	registerPartyLookRoute(app);
	registerPartyTauntRoute(app);

	// The party's newest lines since the merc joined it, or the page before
	// `before`. A merc in no party gets an empty answer with no party.
	app.get(
		"/api/renown/chat/party",
		route(
			Effect.fn("GET /api/renown/chat/party")(function* (c) {
				const database = yield* Database;
				const before = c.req.query("before");
				if (
					before !== undefined &&
					!chatLineIdSchema.safeParse(before).success
				) {
					return yield* refuse(400, "Unknown chat page", CHAT_PRIVATE);
				}
				const writer = chatWriterOf(c, yield* chatMercOf(c));
				if ("refused" in writer) {
					return writer.refused;
				}
				const { steamId } = writer.merc;
				const now = new Date(yield* Clock.currentTimeMillis);
				const answer = yield* database
					.run(async (db): Promise<PartyChatAnswer> => {
						const seat = await findPartySeat(db, steamId, now);
						if (!seat) {
							return { hasOlder: false, lines: [], partyId: null };
						}
						const page = await readPartyChatPage(db, seat, before ?? null);
						return { ...page, partyId: seat.partyId };
					})
					.pipe(orUnavailable(CHAT_UNAVAILABLE));
				return c.json(answer, 200, CHAT_PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/chat/party",
		route(
			Effect.fn("POST /api/renown/chat/party")(function* (c) {
				const database = yield* Database;
				yield* requireOwnSite(c, OWN_SITE);
				const writer = chatWriterOf(c, yield* chatMercOf(c));
				if ("refused" in writer) {
					return writer.refused;
				}
				yield* requireJson(c, "A chat line must be JSON");
				const post = postSchema.safeParse(yield* jsonBody(c));
				if (!post.success) {
					return chatRefusal(c, 400, {
						error: `Keep it to ${CHAT_TEXT_MAX} characters`,
						reason: "invalid",
					});
				}
				const { merc } = writer;
				const context = yield* chatBadgeRules;
				const now = new Date(yield* Clock.currentTimeMillis);
				const result = yield* database
					.run(async (db) => {
						const seat = await findPartySeat(db, merc.steamId, now);
						if (!seat) {
							return null;
						}
						return await postPartyChatLine(
							db,
							{
								address: clientIp(c),
								author: {
									avatar: merc.avatar,
									name: merc.name,
									steamId: merc.steamId,
								},
								role: merc.role,
								source: { kind: "web" },
							},
							seat,
							post.data.text,
							context,
							now
						);
					})
					.pipe(orUnavailable(CHAT_UNAVAILABLE));
				if (!result) {
					return chatRefusal(c, 409, { error: NO_PARTY, reason: "invalid" });
				}
				if ("line" in result) {
					return c.json({ line: result.line }, 201, CHAT_PRIVATE);
				}
				return chatRefusal(
					c,
					result.status,
					result.refusal,
					result.refusal.reason === "rate"
						? { "Retry-After": String(result.refusal.retryAfterSeconds) }
						: {}
				);
			})
		)
	);
}
