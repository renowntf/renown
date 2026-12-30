"use client";

// The support calls of the site: the player's chat and tickets
// (routes/support-chat.ts, routes/tickets.ts) and the control room's
// (routes/tickets-admin.ts). Every answer is read by the parsers of
// game-data tickets.ts, or is the API's own words for why not.

import {
	type PlayerTicket,
	parseOwnTickets,
	parseStaffThread,
	parseStaffTickets,
	parseSupportChat,
	parseTicketThread,
	type StaffTicket,
	type StaffTicketsAnswer,
	type SupportChatAnswer,
	type TicketStatus,
	type TicketThread,
} from "@renown/game-data";

import { isRecord } from "@/lib/api-read";

import { ask, type ChatResult } from "../chat/chat-api";

const UNAVAILABLE = "Support is not available right now. Try again.";
const NOT_SENT = "The message was not sent. Try again.";

const done = (body: unknown) => (isRecord(body) ? true : null);

export function readSupportChat(
	signal: AbortSignal
): Promise<ChatResult<SupportChatAnswer>> {
	return ask(
		"/api/renown/support/chat",
		{ signal },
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
	signal: AbortSignal
): Promise<ChatResult<PlayerTicket[]>> {
	return ask("/api/renown/tickets", { signal }, parseOwnTickets, UNAVAILABLE);
}

export function readOwnTicket(
	number: number,
	signal: AbortSignal
): Promise<ChatResult<TicketThread>> {
	return ask(
		`/api/renown/tickets/${number}`,
		{ signal },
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
	signal: AbortSignal
): Promise<ChatResult<StaffTicketsAnswer>> {
	return ask(
		`/api/renown/admin/tickets${query}`,
		{ signal },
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
		{ signal },
		parseStaffThread,
		"Could not load the ticket"
	);
}

export function answerTicket(
	number: number,
	message: OutgoingMessage,
	close: boolean
): Promise<ChatResult<true>> {
	return ask(
		`/api/renown/admin/tickets/${number}/messages`,
		{ body: { ...message, close }, method: "POST" },
		done,
		"The answer was not sent. Try again."
	);
}

export function changeTicketStatus(
	number: number,
	status: TicketStatus
): Promise<ChatResult<true>> {
	return ask(
		`/api/renown/admin/tickets/${number}/status`,
		{ body: { status }, method: "POST" },
		done,
		"The status was not changed. Try again."
	);
}
