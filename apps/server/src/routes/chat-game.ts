import {
	CHAT_NAME_MAX,
	CHAT_TEXT_MAX,
	chatName,
	TF_CLASS_IDS,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { chatGameLine, chatServerPlace, holdChatPoll } from "../chat/chat-game";
import { CHAT_UNAVAILABLE, chatBadgeRules } from "../chat/chat-merc";
import { postChatLine } from "../chat/chat-post";
import { type ChatLook, chatStartId } from "../chat/chat-store";
import type { ApiError } from "../errors";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireGameServer,
	requireJson,
	route,
} from "../http";
import { shortIdSchema, steamId64Schema } from "../schema-fields";
import { Database } from "../services/database";
import { chatLineIdSchema } from "./chat";
import { NO_STORE } from "./game-server-shared";

// The game servers' bridge to the global chat (game-data chat.ts). A merc
// writes `!g hello` in game and the plugin posts the line here; each server
// holds one request open for the lines written elsewhere (chat-game.ts).
// Both need the sync token and a server id from the allow-list, like every
// game server route. A line from a game takes the same checks as one from
// the site (chat-post.ts): mutes and bans, the rate limit, the length and
// the word filter. A merc's ordinary match chat comes the same way with
// `local`: it shows on the site under the server's name, and the other
// servers' polls leave it out (chat-store.ts readChatAfter).

const NOT_CONFIGURED = "Chat endpoint is not configured";
const UNKNOWN_SERVER = "Unknown chat server";

/** A chat colour as TF2 writes it after \x07: six hex digits. */
const chatColorSchema = z.string().regex(/^[0-9A-Fa-f]{6}$/);
/** The longest title the plugin keeps (cosmetics.inc). */
const LOOK_TITLE_MAX = 48;

const gameLineSchema = z
	.object({
		/** The class the merc is on, when they have picked one. */
		classId: z.enum(TF_CLASS_IDS).nullable().optional(),
		/** Said in the match's own chat, not with `!g`. */
		local: z.literal(true).optional(),
		// Cleaned and cut to the chat's lengths before use. A server whose
		// TF2 cut the name in the middle of a character sends none.
		name: z
			.string()
			.max(CHAT_NAME_MAX * 4)
			.optional(),
		// The merc's look in their own server's chat: their name paint or team
		// colour, and the title they wear. Older plugins send none of it.
		nameColor: chatColorSchema.optional(),
		/** A two-colour paint: the colour of the name's second half. */
		nameColor2: chatColorSchema.optional(),
		serverId: shortIdSchema,
		steamId: steamId64Schema,
		text: z.string().max(CHAT_TEXT_MAX * 4),
		title: z
			.string()
			.min(1)
			.max(LOOK_TITLE_MAX)
			// No control characters: they are TF2's colour codes.
			.regex(/^\P{Cc}+$/u)
			.optional(),
		titleColor: chatColorSchema.optional(),
	})
	.strict();

/** The look a line was sent with, or undefined from an older plugin. */
function sentLook(sent: z.infer<typeof gameLineSchema>): ChatLook | undefined {
	if (!(sent.nameColor || sent.title)) {
		return;
	}
	return {
		...(sent.nameColor ? { nameColor: sent.nameColor } : {}),
		...(sent.nameColor && sent.nameColor2
			? { nameColor2: sent.nameColor2 }
			: {}),
		...(sent.title ? { title: sent.title } : {}),
		...(sent.title && sent.titleColor ? { titleColor: sent.titleColor } : {}),
	};
}

/** The server's id when it is on the allow-list, or a 403 answer. */
function knownServer(
	gameServers: { isKnown(serverId: string): boolean },
	serverId: string | undefined
): Effect.Effect<string, ApiError> {
	return serverId && gameServers.isKnown(serverId)
		? Effect.succeed(serverId)
		: refuse(403, UNKNOWN_SERVER, NO_STORE);
}

export function registerChatGameRoutes(app: Hono<AppEnv>): void {
	// A merc's `!g` line. The answer is the line as the server prints it, or
	// why it was refused, for the plugin to tell the merc.
	app.post(
		"/api/renown/server-chat",
		route(
			Effect.fn("POST /api/renown/server-chat")(function* (c) {
				const database = yield* Database;
				// The token first: without it nothing of the body is looked at.
				const gameServers = yield* requireGameServer(c, NOT_CONFIGURED);
				yield* requireJson(c, "A chat line must be JSON");
				const sent = yield* decode(
					gameLineSchema,
					yield* jsonBody(c),
					400,
					"Invalid chat line"
				);
				const serverId = yield* knownServer(gameServers, sent.serverId);
				const look = sentLook(sent);
				const context = yield* chatBadgeRules;
				const now = new Date(yield* Clock.currentTimeMillis);
				const result = yield* database
					.run(async (db) => {
						const place = await chatServerPlace(db, serverId);
						return await postChatLine(
							db,
							{
								address: null,
								author: {
									avatar: null,
									name: chatName(sent.name ?? ""),
									steamId: sent.steamId,
								},
								look,
								role: null,
								source: {
									...place,
									classId: sent.classId ?? null,
									kind: "server",
									...(sent.local ? { local: true as const } : {}),
									serverId,
								},
							},
							{ text: sent.text },
							context,
							now
						);
					})
					.pipe(orUnavailable(CHAT_UNAVAILABLE));
				if ("line" in result) {
					return c.json(
						{ line: chatGameLine({ ...result.line, look }) },
						201,
						NO_STORE
					);
				}
				return c.json(result.refusal, result.status, NO_STORE);
			})
		)
	);

	// The lines written since `after`, anywhere but on this server. Without
	// `after` (a server that just started) it answers the newest id only, so
	// old lines are not replayed into a game.
	app.get(
		"/api/renown/server-chat/poll",
		route(
			Effect.fn("GET /api/renown/server-chat/poll")(function* (c) {
				const database = yield* Database;
				const serverId = yield* knownServer(
					yield* requireGameServer(c, NOT_CONFIGURED),
					c.req.query("serverId")
				);
				const after = c.req.query("after") ?? "";
				if (after === "") {
					const now = yield* Clock.currentTimeMillis;
					const last = yield* database
						.run((db) => chatStartId(db, now))
						.pipe(orUnavailable(CHAT_UNAVAILABLE));
					return c.json({ last, lines: [] }, 200, NO_STORE);
				}
				const from = yield* decode(
					chatLineIdSchema,
					after,
					400,
					"Unknown chat line"
				);
				const page = yield* database
					.run((db) => holdChatPoll(db, serverId, from, c.req.raw.signal))
					.pipe(orUnavailable(CHAT_UNAVAILABLE));
				return c.json(page, 200, NO_STORE);
			})
		)
	);
}
