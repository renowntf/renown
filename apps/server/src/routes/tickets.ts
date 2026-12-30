import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import {
	type AppContext,
	type AppEnv,
	decode,
	orUnavailable,
	refuse,
	route,
} from "../http";
import { Database } from "../services/database";
import {
	checkFiles,
	readTicketFile,
	saveTicketFiles,
} from "../tickets/ticket-files";
import {
	messageView,
	playerReplySchema,
	playerTicketView,
	ticketNumberOf,
} from "../tickets/ticket-model";
import { cursorOf, listOwnTickets, ownsTicket } from "../tickets/ticket-reads";
import {
	addPlayerMessage,
	readMessages,
	readTicket,
} from "../tickets/ticket-store";
import { registerSupportChatRoutes } from "./support-chat";
import {
	messageBody,
	NO_STORE,
	ownerOf,
	takeReplyTurn,
	UNAVAILABLE,
} from "./ticket-reader";

// A player's own tickets, for their account page (app/account/tickets):
//
//   GET  /api/renown/tickets                    their tickets, newest first,
//       a page at a time: `next` goes back in as ?before=, null on the last
//   GET  /api/renown/tickets/:number            one, with its thread
//   POST /api/renown/tickets/:number/messages   their reply, with files; an
//       `id` (UUID) in a JSON reply makes a retry safe
//   GET  /api/renown/tickets/:number/files/:id  an attachment, for the
//       ticket's player and for staff only
//
// A ticket is theirs when it carries their Steam id (from any source: the
// game, Discord through the link, the Steam bot), their site account, or the
// Discord account linked to their Steam id now.

const FILE_ID = /^[0-9a-f-]{36}$/;

function numberParam(c: AppContext) {
	const number = ticketNumberOf(c.req.param("number"));
	return number === null
		? refuse(404, "No such ticket", NO_STORE)
		: Effect.succeed(number);
}

export function registerTicketRoutes(app: Hono<AppEnv>): void {
	registerSupportChatRoutes(app);

	app.get(
		"/api/renown/tickets",
		route(
			Effect.fn("GET /api/renown/tickets")(function* (c) {
				const { owner } = yield* ownerOf(c);
				const after = cursorOf(c.req.query("before"));
				const database = yield* Database;
				const { next, tickets } = yield* database
					.run((db) => listOwnTickets(db, owner, { after }))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(
					{ next, tickets: tickets.map(playerTicketView) },
					200,
					NO_STORE
				);
			})
		)
	);

	app.get(
		"/api/renown/tickets/:number",
		route(
			Effect.fn("GET /api/renown/tickets/:number")(function* (c) {
				const { owner } = yield* ownerOf(c);
				const number = yield* numberParam(c);
				const database = yield* Database;
				const ticket = yield* database
					.run((db) => readTicket(db, number))
					.pipe(orUnavailable(UNAVAILABLE));
				if (!(ticket && ownsTicket(ticket, owner))) {
					return yield* refuse(404, "No such ticket", NO_STORE);
				}
				const messages = yield* database
					.run((db) => readMessages(db, number))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(
					{
						messages: messages.map((message) => messageView(message, false)),
						ticket: playerTicketView(ticket),
					},
					200,
					NO_STORE
				);
			})
		)
	);

	app.post(
		"/api/renown/tickets/:number/messages",
		route(
			Effect.fn("POST /api/renown/tickets/:number/messages")(function* (c) {
				const { owner, userId } = yield* ownerOf(c);
				const number = yield* numberParam(c);
				const sent = yield* messageBody(c);
				const reply = yield* decode(
					playerReplySchema,
					{ id: sent.id, text: sent.text },
					400,
					"Write a reply first"
				);
				const checked = checkFiles(sent.files);
				if (!checked.ok) {
					return yield* refuse(400, checked.error, NO_STORE);
				}
				const now = yield* Clock.currentTimeMillis;
				yield* takeReplyTurn(userId, now);
				const database = yield* Database;
				const ticket = yield* database
					.run((db) => readTicket(db, number))
					.pipe(orUnavailable(UNAVAILABLE));
				if (!(ticket && ownsTicket(ticket, owner))) {
					return yield* refuse(404, "No such ticket", NO_STORE);
				}
				const message = yield* database
					.run(async (db) => {
						const refs = await saveTicketFiles(
							db,
							number,
							checked.files,
							new Date(now)
						);
						return await addPlayerMessage(
							db,
							ticket,
							reply.text,
							refs,
							now,
							reply.id
						);
					})
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ message: messageView(message, false) }, 201, NO_STORE);
			})
		)
	);

	app.get(
		"/api/renown/tickets/:number/files/:fileId",
		route(
			Effect.fn("GET /api/renown/tickets/:number/files/:fileId")(function* (c) {
				const { isStaff, owner } = yield* ownerOf(c);
				const number = yield* numberParam(c);
				const fileId = c.req.param("fileId") ?? "";
				if (!FILE_ID.test(fileId)) {
					return yield* refuse(404, "No such file", NO_STORE);
				}
				const database = yield* Database;
				const found = yield* database
					.run(async (db) => {
						const ticket = await readTicket(db, number);
						if (!(ticket && (isStaff || ownsTicket(ticket, owner)))) {
							return null;
						}
						return await readTicketFile(db, number, fileId);
					})
					.pipe(orUnavailable(UNAVAILABLE));
				if (!found) {
					return yield* refuse(404, "No such file", NO_STORE);
				}
				const isImage = found.type.startsWith("image/");
				return c.body(found.bytes as Uint8Array<ArrayBuffer>, 200, {
					...NO_STORE,
					"Content-Disposition": `${isImage ? "inline" : "attachment"}; filename="${found.name}"`,
					"Content-Security-Policy": "default-src 'none'; sandbox",
					"Content-Type": isImage ? found.type : "text/plain; charset=utf-8",
					"Cross-Origin-Resource-Policy": "same-site",
					"X-Content-Type-Options": "nosniff",
				});
			})
		)
	);
}
