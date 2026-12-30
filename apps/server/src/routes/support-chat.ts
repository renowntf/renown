import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	requireJson,
	route,
} from "../http";
import { Database } from "../services/database";
import {
	askForPerson,
	type ChatThread,
	readChat,
	sendChatMessage,
} from "../tickets/support-chat";
import {
	chatMessageSchema,
	messageView,
	playerTicketView,
} from "../tickets/ticket-model";
import {
	NO_STORE,
	ownerOf,
	takeReplyTurn,
	UNAVAILABLE,
} from "./ticket-reader";

// "Chat with support" (web: components/support/support-chat.tsx): the
// signed-in player's own chat with staff, on every device they sign in on.
//
//   GET  /api/renown/support/chat           the chat that goes on, or null
//   POST /api/renown/support/chat/messages  { id, text, person? }: the next
//       message; `person` keeps the guide quiet and leaves it to staff;
//       the first one opens the chat. `id` is a UUID the page makes, so a
//       message sent again after a lost answer is stored once. Answers the
//       whole chat.
//   POST /api/renown/support/chat/person    the player wants a person: the
//       guide is quiet from here on. Answers the whole chat.
//
// The guide answers first (guide/guide-answer.ts), as "assistant" and never
// in a person's name; staff see every chat and answer the rest. What is new
// comes on the topic `support:me` (tickets/ticket-events.ts); the page then
// reads this again.

/** The chat as its player sees it: no staff names, no other ids. */
function chatView(chat: ChatThread | null) {
	return (
		chat && {
			messages: chat.messages.map((message) => messageView(message, false)),
			ticket: playerTicketView(chat.ticket),
		}
	);
}

export function registerSupportChatRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/support/chat",
		route(
			Effect.fn("GET /api/renown/support/chat")(function* (c) {
				const { owner } = yield* ownerOf(c);
				const now = yield* Clock.currentTimeMillis;
				const database = yield* Database;
				const chat = yield* database
					.run((db) => readChat(db, owner, now))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(
					{ chat: chatView(chat), notifies: Boolean(owner.steamId) },
					200,
					NO_STORE
				);
			})
		)
	);

	app.post(
		"/api/renown/support/chat/messages",
		route(
			Effect.fn("POST /api/renown/support/chat/messages")(function* (c) {
				const { name, owner, userId } = yield* ownerOf(c);
				yield* requireJson(c, "Message must be JSON");
				const message = yield* decode(
					chatMessageSchema,
					yield* jsonBody(c),
					400,
					"Write a message first"
				);
				const now = yield* Clock.currentTimeMillis;
				yield* takeReplyTurn(userId, now);
				const database = yield* Database;
				const chat = yield* database
					.run((db) =>
						sendChatMessage(db, { name, owner, userId }, message, now)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(
					{ chat: chatView(chat), notifies: Boolean(owner.steamId) },
					201,
					NO_STORE
				);
			})
		)
	);

	app.post(
		"/api/renown/support/chat/person",
		route(
			Effect.fn("POST /api/renown/support/chat/person")(function* (c) {
				const { name, owner, userId } = yield* ownerOf(c);
				yield* requireJson(c, "Request must be JSON");
				const now = yield* Clock.currentTimeMillis;
				const database = yield* Database;
				const chat = yield* database
					.run((db) => askForPerson(db, { name, owner, userId }, now))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(
					{ chat: chatView(chat), notifies: Boolean(owner.steamId) },
					200,
					NO_STORE
				);
			})
		)
	);
}
