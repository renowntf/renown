"use client";

// The support calls of the site: the player's chat and tickets
// (routes/support-chat.ts, routes/tickets.ts) and the control room's
// (routes/tickets-admin.ts). Every answer is read by the parsers of
// game-data tickets.ts, or is the API's own words for why not. A read has a
// time limit: a page reads one at a time (use-live-read.ts), so one that hangs
// would hold back every later one.

import {
	type OwnTicketsAnswer,
	parseOwnTickets,
	parseStaffThread,
	parseStaffTickets,
	parseSupportChat,
	parseTicketThread,
	type StaffTicket,
	type StaffTicketsAnswer,
	type SupportChatAnswer,
	TICKET_STATUSES,
	type TicketStatus,
	type TicketThread,
} from "@renown/game-data";

import { isRecord } from "@/lib/api-read";
import { limited } from "@/lib/request-limit";

import { ask, type ChatResult } from "../chat/chat-api";

const UNAVAILABLE = "Support is not available right now. Try again.";
const NOT_SENT = "The message was not sent. Try again.";

const done = (body: unknown) => (isRecord(body) ? true : null);

/** The status a ticket has now, which is not always the one asked for. */
const storedStatus = (body: unknown): TicketStatus | null =>
	isRecord(body)
		? (TICKET_STATUSES.find((known) => known === body.status) ?? null)
		: null;

/** A list's address, at the page that starts at `before`. */
function atPage(path: string, before: string | null): string {
	return before
		? `${path}${path.includes("?") ? "&" : "?"}before=${before}`
		: path;
}

export function readSupportChat(
	signal: AbortSignal
): Promise<ChatResult<SupportChatAnswer>> {
	return ask(
		"/api/renown/support/chat",
		{ signal: limited(signal) },
		parseSupportChat,
		UNAVAILABLE
	);
}

/** A message with its own id: sent twice, it is stored once. */
export interface OutgoingMessage {
	id: string;
	text: string;
}

export function sendSupportMessage(
	message: OutgoingMessage & {
		/** For staff: the guide does not answer it. */
		person?: boolean;
	}
): Promise<ChatResult<SupportChatAnswer>> {
	return ask(
		"/api/renown/support/chat/messages",
		{ body: message, method: "POST" },
		parseSupportChat,
		NOT_SENT
	);
}

/** The guide is quiet from here on, and staff have the chat. */
export function askForPerson(): Promise<ChatResult<SupportChatAnswer>> {
	return ask(
		"/api/renown/support/chat/person",
		{ body: {}, method: "POST" },
		parseSupportChat,
		"Staff were not asked. Try again."
	);
}

export function readOwnTickets(
	before: string | null,
	signal: AbortSignal
): Promise<ChatResult<OwnTicketsAnswer>> {
	return ask(
		atPage("/api/renown/tickets", before),
		{ signal: limited(signal) },
		parseOwnTickets,
		UNAVAILABLE
	);
}

export function readOwnTicket(
	number: number,
	signal: AbortSignal
): Promise<ChatResult<TicketThread>> {
	return ask(
		`/api/renown/tickets/${number}`,
		{ signal: limited(signal) },
		parseTicketThread,
		UNAVAILABLE
	);
}

export function replyToTicket(
	number: number,
	message: OutgoingMessage
): Promise<ChatResult<true>> {
	return ask(
		`/api/renown/tickets/${number}/messages`,
		{ body: message, method: "POST" },
		done,
		NOT_SENT
	);
}

// The calls below are for admins. The API checks the role on every one.

export function readStaffTickets(
	query: string,
	before: string | null,
	signal: AbortSignal
): Promise<ChatResult<StaffTicketsAnswer>> {
	return ask(
		atPage(`/api/renown/admin/tickets${query}`, before),
		{ signal: limited(signal) },
		parseStaffTickets,
		"Could not load the tickets"
	);
}

export function readStaffTicket(
	number: number,
	signal: AbortSignal
): Promise<ChatResult<TicketThread<StaffTicket>>> {
	return ask(
		`/api/renown/admin/tickets/${number}`,
		{ signal: limited(signal) },
		parseStaffThread,
		"Could not load the ticket"
	);
}

/** `seen` is when the last player message on the page was sent: a later one
 * keeps the ticket open. The same for changeTicketStatus. */
export function answerTicket(
	number: number,
	message: OutgoingMessage,
	{ close, seen }: { close: boolean; seen: string | undefined }
): Promise<ChatResult<TicketStatus>> {
	return ask(
		`/api/renown/admin/tickets/${number}/messages`,
		{ body: { ...message, close, seen }, method: "POST" },
		storedStatus,
		"The answer was not sent. Try again."
	);
}

export function changeTicketStatus(
	number: number,
	status: TicketStatus,
	seen: string | undefined
): Promise<ChatResult<TicketStatus>> {
	return ask(
		`/api/renown/admin/tickets/${number}/status`,
		{ body: { seen, status }, method: "POST" },
		storedStatus,
		"The status was not changed. Try again."
	);
}
