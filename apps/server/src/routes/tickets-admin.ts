import { env } from "@renown/env/server";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { requireAdmin } from "../admin-access";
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
import { Auth } from "../services/auth";
import { Database } from "../services/database";
import { addStaffMessage, setTicketStatus } from "../tickets/ticket-answers";
import {
	messageView,
	staffReplySchema,
	staffTicketView,
	statusChangeSchema,
	TICKET_SOURCES,
	TICKET_STATUSES,
	type TicketSource,
	ticketNumberOf,
} from "../tickets/ticket-model";
import {
	cursorOf,
	listTickets,
	type StaffQuery,
} from "../tickets/ticket-reads";
import { readMessages, readTicket } from "../tickets/ticket-store";

// The control room's Support pages (web: components/admin/admin-tickets.tsx),
// staff only:
//
//   GET  /api/renown/admin/tickets                   the list: ?status=
//       (active, open, guided, answered, closed, all), ?source=, ?q= (a
//       number, a Steam id, a report id or a Discord id), ?before= (the
//       `next` of the page before). "guided" is open and answered by the
//       guide; "open" waits for a person.
//   GET  /api/renown/admin/tickets/:number           one, with its thread
//   POST /api/renown/admin/tickets/:number/messages  an answer, and
//       { close: true } to close with it. An `id` (UUID) makes a retry safe.
//   POST /api/renown/admin/tickets/:number/status    close or reopen
//
// Both take `seen`, when the last player message on the page was sent: a
// later one keeps the ticket open. Both answer the status as it is stored.
//
// An answer or a close reaches the player on the site, and in Discord or
// Steam when they wrote there (tickets/ticket-outbox.ts).

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
const UNAVAILABLE = "Tickets are not available right now";

function queryOf(c: AppContext): StaffQuery {
	const status = c.req.query("status") ?? "active";
	const source = c.req.query("source");
	return {
		after: cursorOf(c.req.query("before")),
		q: c.req.query("q")?.slice(0, 64),
		...(TICKET_SOURCES.includes(source as TicketSource)
			? { source: source as TicketSource }
			: {}),
		status:
			status === "all" ||
			status === "active" ||
			status === "guided" ||
			TICKET_STATUSES.includes(status as never)
				? (status as StaffQuery["status"])
				: "active",
	};
}

const dateOf = (value: string | undefined) =>
	value ? new Date(value) : undefined;

/** The staff member's name for the thread; players never see it. */
const staffName = Effect.fnUntraced(function* (c: AppContext) {
	const auth = yield* Auth;
	const session = yield* auth.session(c.req.raw.headers);
	const name = session?.user.name;
	return typeof name === "string" && name.trim()
		? name.trim().slice(0, 64)
		: "Staff";
});

const ticketOf = Effect.fnUntraced(function* (c: AppContext) {
	const number = ticketNumberOf(c.req.param("number"));
	if (number === null) {
		return yield* refuse(404, "No such ticket", NO_STORE);
	}
	const database = yield* Database;
	const ticket = yield* database
		.run((db) => readTicket(db, number))
		.pipe(orUnavailable(UNAVAILABLE));
	if (!ticket) {
		return yield* refuse(404, "No such ticket", NO_STORE);
	}
	return ticket;
});

export function registerTicketAdminRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/admin/tickets",
		route(
			Effect.fn("GET /api/renown/admin/tickets")(function* (c) {
				yield* requireAdmin(c);
				const query = queryOf(c);
				const database = yield* Database;
				const { counts, next, tickets } = yield* database
					.run((db) => listTickets(db, query))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(
					{ counts, next, tickets: tickets.map(staffTicketView) },
					200,
					NO_STORE
				);
			})
		)
	);

	app.get(
		"/api/renown/admin/tickets/:number",
		route(
			Effect.fn("GET /api/renown/admin/tickets/:number")(function* (c) {
				yield* requireAdmin(c);
				const ticket = yield* ticketOf(c);
				const database = yield* Database;
				const messages = yield* database
					.run((db) => readMessages(db, ticket._id))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json(
					{
						messages: messages.map((message) => messageView(message, true)),
						ticket: staffTicketView(ticket),
					},
					200,
					NO_STORE
				);
			})
		)
	);

	app.post(
		"/api/renown/admin/tickets/:number/messages",
		route(
			Effect.fn("POST /api/renown/admin/tickets/:number/messages")(
				function* (c) {
					yield* requireAdmin(c);
					yield* requireJson(c, "Answer must be JSON");
					const answer = yield* decode(
						staffReplySchema,
						yield* jsonBody(c),
						400,
						"Write an answer first"
					);
					const ticket = yield* ticketOf(c);
					const name = yield* staffName(c);
					const now = yield* Clock.currentTimeMillis;
					const database = yield* Database;
					const { message, status } = yield* database
						.run((db) =>
							addStaffMessage(
								db,
								ticket,
								{
									close: answer.close === true,
									id: answer.id,
									seen: dateOf(answer.seen),
									staffName: name,
									text: answer.text,
								},
								env.RENOWN_WEB_URL,
								now
							)
						)
						.pipe(orUnavailable(UNAVAILABLE));
					return c.json(
						{ message: messageView(message, true), status },
						201,
						NO_STORE
					);
				}
			)
		)
	);

	app.post(
		"/api/renown/admin/tickets/:number/status",
		route(
			Effect.fn("POST /api/renown/admin/tickets/:number/status")(function* (c) {
				yield* requireAdmin(c);
				yield* requireJson(c, "Status must be JSON");
				const change = yield* decode(
					statusChangeSchema,
					yield* jsonBody(c),
					400,
					"Unknown status"
				);
				const ticket = yield* ticketOf(c);
				const now = yield* Clock.currentTimeMillis;
				const database = yield* Database;
				const status = yield* database
					.run((db) =>
						setTicketStatus(
							db,
							ticket,
							{ seen: dateOf(change.seen), status: change.status },
							env.RENOWN_WEB_URL,
							now
						)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ status }, 200, NO_STORE);
			})
		)
	);
}
