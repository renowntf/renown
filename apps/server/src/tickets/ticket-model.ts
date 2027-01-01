import {
	TICKET_STATUSES,
	TICKET_TEXT_MAX,
	type TicketAuthor,
	type TicketGuideLink,
	type TicketSource,
	type TicketStatus,
} from "@renown/game-data";
import { z } from "zod";

import { ERROR_ID, MATCH_ID, REPORT_ID } from "../trace/trace-model";

// What a ticket is: one player's report, numbered for people (#1042), with
// its thread of messages between the player and staff. A report from the
// site, the game, Discord or the Steam bot opens one (ticket-store.ts); staff
// answer and close it in the control room, and the answer goes back where the
// player wrote (ticket-outbox.ts) and to their account page.

export {
	TICKET_SOURCES,
	TICKET_STATUSES,
	type TicketSource,
	type TicketStatus,
} from "@renown/game-data";

/** Where the server and map came from: the player, or their last match. */
export type PlaceFrom = "reporter" | "live" | "session";

/** The first ticket is #1001: a number a player can read out. */
export const FIRST_TICKET = 1000;
export const TEXT_MAX = TICKET_TEXT_MAX;
export const SHORT_MAX = 80;

const STEAM_ID = /^76561(?:19|20)\d{10}$/;
export const steamIdSchema = z.string().regex(STEAM_ID);

export interface TicketFileRef {
	id: string;
	name: string;
	size: number;
	type: string;
}

export interface StoredTicket {
	_id: number;
	/** The guide answered last, and nobody asked for a person
	 * (guide-messages.ts). Tickets from before it have no such field. */
	assistant?: boolean;
	category: string | null;
	closedAt: Date | null;
	createdAt: Date;
	discordUserId: string | null;
	errorId: string | null;
	/** When it happened: the player's words in `when`, else the report's time. */
	happenedAt: Date;
	map: string | null;
	matchId: string | null;
	messageCount: number;
	placeFrom: PlaceFrom | null;
	reporterName: string | null;
	reportId: string | null;
	/** The id the site's report form gave its draft (site-report.ts). */
	sentId?: string;
	server: string | null;
	source: TicketSource;
	/** When staff were told that the player waits (ticket-staff.ts). Null or
	 * missing: not since the last staff answer. */
	staffToldAt?: Date | null;
	status: TicketStatus;
	steamId: string | null;
	subject: string;
	updatedAt: Date;
	userId: string | null;
	when: string | null;
}

export interface StoredTicketMessage {
	_id: string;
	at: Date;
	author: TicketAuthor;
	/** Staff only: who answered, shown to staff, never to the player. */
	authorName: string | null;
	files: TicketFileRef[];
	/** The assistant only: the page of the guide its answer is from. */
	guide?: TicketGuideLink[];
	text: string;
	ticket: number;
}

/** What opens a ticket, from any source, before the store numbers it. */
export interface TicketInput {
	category?: string | null;
	discordUserId?: string | null;
	errorId?: string | null;
	map?: string | null;
	matchId?: string | null;
	/** The sender's own id for the first message, so a retry is one message. */
	messageId?: string;
	reporterName?: string | null;
	reportId?: string | null;
	/** The report form's id for its draft, one ticket each. */
	sentId?: string;
	server?: string | null;
	source: TicketSource;
	steamId?: string | null;
	text: string;
	userId?: string | null;
	when?: string | null;
}

/** One line of a text field: trimmed, collapsed, capped; null when empty. */
export function line(value: unknown, max = SHORT_MAX): string | null {
	if (typeof value !== "string") {
		return null;
	}
	const text = value.replace(/\s+/g, " ").trim().slice(0, max);
	return text || null;
}

/** A message body: control characters dropped, capped. */
export function body(value: string): string {
	const kept = [...value.replace(/\r\n?/g, "\n")].filter((char) => {
		const code = char.charCodeAt(0);
		return code === 9 || code === 10 || (code >= 32 && code !== 127);
	});
	return kept.join("").trim().slice(0, TEXT_MAX);
}

/**
 * The subject staff see in the list: the first line of the report. A long line
 * ends after a whole word, with three dots.
 */
export function subjectOf(text: string): string {
	const first = line(text.split("\n")[0] ?? "", TEXT_MAX);
	if (!first) {
		return "(no text)";
	}
	if (first.length <= SHORT_MAX) {
		return first;
	}
	const kept = first.slice(0, SHORT_MAX - 2);
	const space = kept.lastIndexOf(" ");
	const words =
		space > SHORT_MAX / 2 ? kept.slice(0, space) : kept.slice(0, -1);
	return `${words}...`;
}

/**
 * Trace ids written in a report's text: "R-7KQ2M9XD", "E-...", a match id.
 * A player pastes the one an error screen or the game showed them.
 */
export function traceIdsIn(text: string): {
	errorId: string | null;
	matchId: string | null;
	reportId: string | null;
} {
	const words = text.split(/[\s,;()[\]<>"']+/);
	const find = (pattern: RegExp) =>
		words
			.map((word) => word.replace(/[.!?:]+$/, ""))
			.find((word) => pattern.test(word)) ?? null;
	return {
		errorId: find(ERROR_ID),
		matchId: find(MATCH_ID),
		reportId: find(REPORT_ID),
	};
}

/** "#1042", "1042" or "ticket 1042" to 1042, or null. */
export function ticketNumberOf(value: unknown): number | null {
	const text = String(value ?? "")
		.trim()
		.replace(/^(ticket\s*)?#?/i, "");
	if (!/^\d{4,9}$/.test(text)) {
		return null;
	}
	const number = Number(text);
	return number > FIRST_TICKET ? number : null;
}

export function fileUrl(ticket: number, fileId: string): string {
	return `/api/renown/tickets/${ticket}/files/${fileId}`;
}

export interface TicketMessageView {
	at: string;
	author: TicketAuthor;
	files: (TicketFileRef & { url: string })[];
	/** The assistant only. */
	guide?: TicketGuideLink[];
	id: string;
	/** Staff only. */
	name?: string | null;
	text: string;
}

/** A ticket as its player sees it: no staff names, no other ids. */
export function playerTicketView(ticket: StoredTicket) {
	return {
		assistant: ticket.assistant === true,
		category: ticket.category,
		closedAt: ticket.closedAt?.toISOString() ?? null,
		createdAt: ticket.createdAt.toISOString(),
		happenedAt: ticket.happenedAt.toISOString(),
		map: ticket.map,
		number: ticket._id,
		placeFrom: ticket.placeFrom,
		server: ticket.server,
		source: ticket.source,
		status: ticket.status,
		subject: ticket.subject,
		updatedAt: ticket.updatedAt.toISOString(),
		when: ticket.when,
	};
}

/** A ticket as staff see it: who sent it and the trace ids to follow. */
export function staffTicketView(ticket: StoredTicket) {
	return {
		...playerTicketView(ticket),
		discordUserId: ticket.discordUserId,
		errorId: ticket.errorId,
		matchId: ticket.matchId,
		messageCount: ticket.messageCount,
		// A guest's report: there is nobody an answer could reach.
		noAccount: !(ticket.discordUserId || ticket.steamId || ticket.userId),
		reporterName: ticket.reporterName,
		reportId: ticket.reportId,
		steamId: ticket.steamId,
		userId: ticket.userId,
	};
}

export function messageView(
	message: StoredTicketMessage,
	forStaff: boolean
): TicketMessageView {
	return {
		at: message.at.toISOString(),
		author: message.author,
		files: message.files.map((file) => ({
			...file,
			url: fileUrl(message.ticket, file.id),
		})),
		...(message.guide ? { guide: message.guide } : {}),
		id: message._id,
		...(forStaff ? { name: message.authorName } : {}),
		text: message.text,
	};
}

/** The sender's own id for a message: sent again, it is the same message. */
const messageIdSchema = z.uuid().optional();

/** When the last player message on the staff member's page was sent: a later
 * one keeps the ticket open when they close it. */
const seenSchema = z.iso.datetime().optional();

/** A staff answer or a status change from the control room. */
export const staffReplySchema = z.object({
	close: z.boolean().optional(),
	id: messageIdSchema,
	seen: seenSchema,
	text: z.string().trim().min(1).max(TEXT_MAX),
});

export const statusChangeSchema = z.object({
	seen: seenSchema,
	status: z.enum(TICKET_STATUSES),
});

/** A player's reply on the site, the Steam bot or Discord. */
export const playerReplySchema = z.object({
	id: messageIdSchema,
	text: z.string().trim().min(1).max(TEXT_MAX),
});

/** A message of the support chat: always with its id, so a retry is safe.
 * `person` is for staff: the guide does not answer it. */
export const chatMessageSchema = playerReplySchema
	.required()
	.extend({ person: z.boolean().optional() });

/** A ticket the Steam bot opens for the player who messaged it. */
export const botTicketSchema = z.object({
	id: messageIdSchema,
	map: z.string().max(SHORT_MAX).optional(),
	name: z.string().max(64).optional(),
	server: z.string().max(SHORT_MAX).optional(),
	steamId: steamIdSchema,
	text: z.string().trim().min(3).max(TEXT_MAX),
	when: z.string().max(SHORT_MAX).optional(),
});

export const botReplySchema = z.object({
	id: messageIdSchema,
	steamId: steamIdSchema,
	text: z.string().trim().min(1).max(TEXT_MAX),
});

export const outboxAckSchema = z.object({
	delivered: z.array(z.string().max(64)).max(100).default([]),
	failed: z.array(z.string().max(64)).max(100).default([]),
});
