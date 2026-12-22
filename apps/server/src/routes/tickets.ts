import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { staffOfSession } from "../admin-access";
import {
	type AppContext,
	type AppEnv,
	decode,
	orUnavailable,
	refuse,
	requireSession,
	route,
} from "../http";
import { readStaffStep } from "../second-step-guard";
import { Database } from "../services/database";
import { storedUserIds } from "../steam-account";
import { findSteamIdForUser } from "../store";
import {
	checkFiles,
	filesOfForm,
	type IncomingFile,
	readTicketFile,
	saveTicketFiles,
} from "../tickets/ticket-files";
import {
	messageView,
	playerReplySchema,
	playerTicketView,
	ticketNumberOf,
} from "../tickets/ticket-model";
import {
	addPlayerMessage,
	listOwnTickets,
	ownsTicket,
	readMessages,
	readTicket,
	type TicketOwner,
} from "../tickets/ticket-store";
import { createLimiter } from "../trace/trace-limits";

// A player's own tickets, for their account page (app/account/tickets):
//
//   GET  /api/renown/tickets                    their tickets, newest first
//   GET  /api/renown/tickets/:number            one, with its thread
//   POST /api/renown/tickets/:number/messages   their reply, with files
//   GET  /api/renown/tickets/:number/files/:id  an attachment, for the
//       ticket's player and for staff only
//
// A ticket is theirs when it carries their Steam id (from any source: the
// game, Discord through the link, the Steam bot) or their site account.

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
const UNAVAILABLE = "Tickets are not available right now";
const FILE_ID = /^[0-9a-f-]{36}$/;

/** Replies one player may send. */
const replyLimiter = createLimiter(10, 10 * 60_000);

export function clearTicketLimiters(): void {
	replyLimiter.clear();
}

/** The signed-in reader: their account and its Steam id. */
const ownerOf = Effect.fnUntraced(function* (c: AppContext) {
	const session = yield* requireSession(c, NO_STORE);
	const steamId = yield* findSteamIdForUser(session.user.id);
	const owner: TicketOwner = {
		steamId: steamId ?? null,
		userIds: storedUserIds(session.user.id),
	};
	// Staff rights need their second step too, as on the admin routes.
	const isStaff =
		staffOfSession(session)?.role === "admin" &&
		(yield* readStaffStep(session, session.user.id)).missing === null;
	return { isStaff, owner, userId: session.user.id };
});

/** A text and files from a JSON body or a multipart form. */
export const messageBody = Effect.fnUntraced(function* (c: AppContext) {
	const type = c.req.header("content-type")?.toLowerCase() ?? "";
	if (type.startsWith("multipart/form-data")) {
		const form = yield* Effect.promise(() =>
			c.req.raw.formData().catch(() => null)
		);
		if (!form) {
			return yield* refuse(400, "Invalid form", NO_STORE);
		}
		const files = yield* Effect.promise(() => filesOfForm(form));
		return { files, text: form.get("text") };
	}
	const json = (yield* Effect.promise(() =>
		c.req.json().catch(() => null)
	)) as { text?: unknown } | null;
	return { files: [] as IncomingFile[], text: json?.text };
});

function numberParam(c: AppContext) {
	const number = ticketNumberOf(c.req.param("number"));
	return number === null ? refuse(404, "No such ticket", NO_STORE) : Effect.succeed(number);
}

export function registerTicketRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/tickets",
		route(
			Effect.fn("GET /api/renown/tickets")(function* (c) {
				const { owner } = yield* ownerOf(c);
				const database = yield* Database;
				const tickets = yield* database
					.run((db) => listOwnTickets(db, owner))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(
					{ tickets: tickets.map(playerTicketView) },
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
					{ text: sent.text },
					400,
					"Write a reply first"
				);
				const checked = checkFiles(sent.files);
				if (!checked.ok) {
					return yield* refuse(400, checked.error, NO_STORE);
				}
				const now = yield* Clock.currentTimeMillis;
				if (!replyLimiter.allow(userId, now)) {
					return yield* refuse(
						429,
						"You sent several replies just now. Try again in a few minutes.",
						NO_STORE
					);
				}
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
						return await addPlayerMessage(db, ticket, reply.text, refs, now);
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
