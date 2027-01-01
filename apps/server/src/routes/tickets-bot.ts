import { createHash, timingSafeEqual } from "node:crypto";

import { env } from "@renown/env/server";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import {
	type AppContext,
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	route,
} from "../http";
import { Database } from "../services/database";
import { noteBotPull } from "../tickets/bot-silence";
import { reportOnce } from "../tickets/site-report";
import {
	botReplySchema,
	botTicketSchema,
	outboxAckSchema,
	steamIdSchema,
	ticketNumberOf,
} from "../tickets/ticket-model";
import {
	ackNotices,
	OUTBOX_CHANNELS,
	type OutboxChannel,
	pullNotices,
} from "../tickets/ticket-outbox";
import { listOwnTickets } from "../tickets/ticket-reads";
import {
	addPlayerMessage,
	createTicket,
	readTicket,
} from "../tickets/ticket-store";
import { createLimiter } from "../trace/trace-limits";

// What the bots call with the bot service token (RENOWN_BOT_API_TOKEN):
//
//   POST /api/renown/bot/tickets                 the Steam bot opens a ticket
//       for the SteamID64 that messaged it. Sent again with its id after a
//       lost answer, it is the same ticket; a reply below works the same way
//   GET  /api/renown/bot/tickets?steamId=        that player's tickets
//   POST /api/renown/bot/tickets/:number/messages  their reply
//   GET  /api/renown/bot/outbox?for=steam|discord  staff answers to send
//   POST /api/renown/bot/outbox/ack?for=...      which went out, which never can
//
// Discord's /report opens its tickets in process (discord/data.ts); the
// Discord presence container only pulls the outbox. Without the token set,
// every route here answers 503.

const NO_STORE = { "Cache-Control": "no-store" } as const;
const UNAVAILABLE = "Tickets are not available right now";

const ticketLimiter = createLimiter(5, 10 * 60_000);
const replyLimiter = createLimiter(20, 10 * 60_000);

export function clearBotLimiters(): void {
	ticketLimiter.clear();
	replyLimiter.clear();
}

function digest(value: string): Buffer {
	return createHash("sha256").update(value).digest();
}

/** True when the request carries the bot service token. */
export function botAuthorized(
	authorization: string | undefined,
	token: string | undefined
): boolean {
	if (!(token && authorization?.startsWith("Bearer "))) {
		return false;
	}
	return timingSafeEqual(digest(authorization.slice(7)), digest(token));
}

const requireBot = Effect.fnUntraced(function* (c: AppContext) {
	if (!botAuthorized(c.req.header("authorization"), env.RENOWN_BOT_API_TOKEN)) {
		return yield* refuse(503, "Bot endpoint is not configured", NO_STORE);
	}
});

function channelOf(c: AppContext) {
	const channel = c.req.query("for");
	return OUTBOX_CHANNELS.includes(channel as OutboxChannel)
		? Effect.succeed(channel as OutboxChannel)
		: refuse(400, "Say which bot: ?for=discord or ?for=steam", NO_STORE);
}

export function registerTicketBotRoutes(app: Hono<AppEnv>): void {
	app.post(
		"/api/renown/bot/tickets",
		route(
			Effect.fn("POST /api/renown/bot/tickets")(function* (c) {
				yield* requireBot(c);
				yield* requireJson(c, "Ticket must be JSON");
				const input = yield* decode(
					botTicketSchema,
					yield* jsonBody(c),
					400,
					"Invalid ticket"
				);
				const now = yield* Clock.currentTimeMillis;
				if (!ticketLimiter.allow(input.steamId, now)) {
					return yield* refuse(429, "Too many reports just now", NO_STORE);
				}
				const { text } = input;
				const sentId = input.id ? `${input.steamId}-${input.id}` : undefined;
				const database = yield* Database;
				const ticket = yield* database
					.run((db) =>
						reportOnce(db, { id: sentId, text, userId: null }, now, () =>
							createTicket(
								db,
								{
									map: input.map,
									messageId: sentId,
									reporterName: input.name,
									sentId,
									server: input.server,
									source: "steam",
									steamId: input.steamId,
									text,
									when: input.when,
								},
								[],
								now
							)
						)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(
					{
						map: ticket.map,
						number: ticket._id,
						placeFrom: ticket.placeFrom,
						server: ticket.server,
						url: `${env.RENOWN_WEB_URL.replace(/\/+$/, "")}/account/tickets/${ticket._id}`,
					},
					201,
					NO_STORE
				);
			})
		)
	);

	app.get(
		"/api/renown/bot/tickets",
		route(
			Effect.fn("GET /api/renown/bot/tickets")(function* (c) {
				yield* requireBot(c);
				const steamId = yield* decode(
					steamIdSchema,
					c.req.query("steamId"),
					400,
					"Invalid Steam id"
				);
				const database = yield* Database;
				const { tickets } = yield* database
					.run((db) => listOwnTickets(db, { steamId }))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(
					{
						tickets: tickets.slice(0, 10).map((ticket) => ({
							number: ticket._id,
							status: ticket.status,
							subject: ticket.subject,
							updatedAt: ticket.updatedAt.toISOString(),
						})),
					},
					200,
					NO_STORE
				);
			})
		)
	);

	app.post(
		"/api/renown/bot/tickets/:number/messages",
		route(
			Effect.fn("POST /api/renown/bot/tickets/:number/messages")(function* (c) {
				yield* requireBot(c);
				yield* requireJson(c, "Reply must be JSON");
				const reply = yield* decode(
					botReplySchema,
					yield* jsonBody(c),
					400,
					"Invalid reply"
				);
				const number = ticketNumberOf(c.req.param("number"));
				const now = yield* Clock.currentTimeMillis;
				if (!replyLimiter.allow(reply.steamId, now)) {
					return yield* refuse(429, "Too many replies just now", NO_STORE);
				}
				const database = yield* Database;
				const ticket =
					number === null
						? null
						: yield* database
								.run((db) => readTicket(db, number))
								.pipe(orUnavailable(UNAVAILABLE));
				if (!ticket || ticket.steamId !== reply.steamId) {
					return yield* refuse(404, "No such ticket", NO_STORE);
				}
				yield* database
					.run((db) =>
						addPlayerMessage(db, ticket, reply.text, [], now, reply.id)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ number: ticket._id, status: "open" }, 201, NO_STORE);
			})
		)
	);

	app.get(
		"/api/renown/bot/outbox",
		route(
			Effect.fn("GET /api/renown/bot/outbox")(function* (c) {
				yield* requireBot(c);
				const channel = yield* channelOf(c);
				const now = yield* Clock.currentTimeMillis;
				const database = yield* Database;
				const notices = yield* database
					.run(async (db) => {
						await noteBotPull(db, channel, now);
						return await pullNotices(db, channel, now);
					})
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ notices }, 200, NO_STORE);
			})
		)
	);

	app.post(
		"/api/renown/bot/outbox/ack",
		route(
			Effect.fn("POST /api/renown/bot/outbox/ack")(function* (c) {
				yield* requireBot(c);
				const channel = yield* channelOf(c);
				yield* requireJson(c, "Ack must be JSON");
				const ack = yield* decode(
					outboxAckSchema,
					yield* jsonBody(c),
					400,
					"Invalid ack"
				);
				const now = yield* Clock.currentTimeMillis;
				const database = yield* Database;
				const changed = yield* database
					.run((db) => ackNotices(db, channel, ack, now))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ changed }, 200, NO_STORE);
			})
		)
	);
}
