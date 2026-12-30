// Support tickets as the API answers them and the site shows them: a
// player's own (routes/tickets.ts, routes/support-chat.ts) and the control
// room's (routes/tickets-admin.ts). The support chat is a ticket too, one of
// the category below, so there is one store and one thread. The parsers read
// an answer strictly: a wrong one is null, never half a ticket.

import { isRecord } from "./lib/numbers";
import { nonNegativeInt, oneOf, parsedList } from "./lib/parse";

export const TICKET_STATUSES = ["open", "answered", "closed"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_SOURCES = ["discord", "steam", "site", "game"] as const;
export type TicketSource = (typeof TICKET_SOURCES)[number];

/** The longest message, from the player and from staff. */
export const TICKET_TEXT_MAX = 2000;

/** The category of a ticket opened by "Chat with support". */
export const SUPPORT_CHAT_CATEGORY = "chat";

/** Files of a ticket come from here only (routes/tickets.ts). */
const FILE_PATH = /^\/api\/renown\/tickets\/\d+\/files\/[0-9a-f-]+$/;

export interface TicketFile {
	id: string;
	name: string;
	type: string;
	/** A path of the API. */
	url: string;
}

/** Who wrote a message. "assistant" is a search of the player guide, no
 * person: it answers first in the support chat. */
export const TICKET_AUTHORS = ["player", "staff", "assistant"] as const;
export type TicketAuthor = (typeof TICKET_AUTHORS)[number];

/** The page of the guide an answer is from. */
export interface TicketGuideLink {
	/** On the docs site, "/docs/contracts#rerolls". */
	path: string;
	title: string;
}

const GUIDE_PATH = /^\/docs(?:\/[a-z0-9-]+)?(?:#[\p{L}\p{N}_-]+)?$/u;

export interface TicketMessage {
	at: string;
	author: TicketAuthor;
	files: TicketFile[];
	/** The assistant's source. Nobody else's message has it. */
	guide: TicketGuideLink[];
	id: string;
	/** Who answered. Staff only: a player's answer never has it. */
	name: string | null;
	text: string;
}

/** A ticket as its player sees it. */
export interface PlayerTicket {
	/** The guide answered last, and nobody asked for a person. */
	assistant: boolean;
	category: string | null;
	createdAt: string;
	map: string | null;
	number: number;
	server: string | null;
	source: TicketSource;
	status: TicketStatus;
	subject: string;
	updatedAt: string;
}

/** A ticket as staff see it: also who sent it and the ids to follow. */
export interface StaffTicket extends PlayerTicket {
	errorId: string | null;
	matchId: string | null;
	messageCount: number;
	/** Sent without an account, so an answer reaches nobody. */
	noAccount: boolean;
	reporterName: string | null;
	reportId: string | null;
	steamId: string | null;
}

export interface TicketThread<T extends PlayerTicket = PlayerTicket> {
	/** Oldest first. */
	messages: TicketMessage[];
	ticket: T;
}

/** The answer of GET /api/renown/support/chat. */
export interface SupportChatAnswer {
	/** The chat that goes on with the next message; null before the first. */
	chat: TicketThread | null;
	/** Whether a staff answer also comes as a notification (Steam linked). */
	notifies: boolean;
}

/** The answer of GET /api/renown/tickets: one page. */
export interface OwnTicketsAnswer {
	/** Asks for the next page; null when this is the last one. */
	next: string | null;
	tickets: PlayerTicket[];
}

/** "open" waits for a person. "guided" is open too, and the guide answered. */
export type TicketCounts = Record<TicketStatus | "guided", number>;

/** The answer of GET /api/renown/admin/tickets: one page. */
export interface StaffTicketsAnswer {
	counts: TicketCounts;
	next: string | null;
	tickets: StaffTicket[];
}

const str = (value: unknown): string | null =>
	typeof value === "string" ? value : null;

function parseFile(value: unknown): TicketFile | null {
	if (!isRecord(value)) {
		return null;
	}
	const id = str(value.id);
	const name = str(value.name);
	const url = str(value.url);
	return id && name && url && FILE_PATH.test(url)
		? { id, name, type: str(value.type) ?? "", url }
		: null;
}

function parseGuideLink(value: unknown): TicketGuideLink | null {
	if (!isRecord(value)) {
		return null;
	}
	const path = str(value.path);
	const title = str(value.title);
	return path && title && GUIDE_PATH.test(path) ? { path, title } : null;
}

export function parseTicketMessage(value: unknown): TicketMessage | null {
	if (!isRecord(value)) {
		return null;
	}
	const at = str(value.at);
	const id = str(value.id);
	const text = str(value.text);
	const { author } = value;
	return at && id && oneOf(TICKET_AUTHORS, author) && text !== null
		? {
				at,
				author,
				files: parsedList(value.files, parseFile),
				guide:
					author === "assistant" ? parsedList(value.guide, parseGuideLink) : [],
				id,
				name: str(value.name),
				text,
			}
		: null;
}

export function parsePlayerTicket(value: unknown): PlayerTicket | null {
	if (!isRecord(value)) {
		return null;
	}
	const { number, source, status } = value;
	const createdAt = str(value.createdAt);
	const updatedAt = str(value.updatedAt);
	return typeof number === "number" &&
		Number.isSafeInteger(number) &&
		oneOf(TICKET_SOURCES, source) &&
		oneOf(TICKET_STATUSES, status) &&
		createdAt &&
		updatedAt
		? {
				assistant: value.assistant === true,
				category: str(value.category),
				createdAt,
				map: str(value.map),
				number,
				server: str(value.server),
				source,
				status,
				subject: str(value.subject) ?? "",
				updatedAt,
			}
		: null;
}

export function parseStaffTicket(value: unknown): StaffTicket | null {
	const ticket = parsePlayerTicket(value);
	return ticket && isRecord(value)
		? {
				...ticket,
				errorId: str(value.errorId),
				matchId: str(value.matchId),
				messageCount: nonNegativeInt(value.messageCount) ?? 0,
				noAccount: value.noAccount === true,
				reporterName: str(value.reporterName),
				reportId: str(value.reportId),
				steamId: str(value.steamId),
			}
		: null;
}

function parseThread<T extends PlayerTicket>(
	value: unknown,
	parse: (ticket: unknown) => T | null
): TicketThread<T> | null {
	if (!(isRecord(value) && Array.isArray(value.messages))) {
		return null;
	}
	const ticket = parse(value.ticket);
	return (
		ticket && {
			messages: parsedList(value.messages, parseTicketMessage),
			ticket,
		}
	);
}

/** The answer of GET /api/renown/tickets/:number. */
export const parseTicketThread = (value: unknown): TicketThread | null =>
	parseThread(value, parsePlayerTicket);

/** The answer of GET /api/renown/admin/tickets/:number. */
export const parseStaffThread = (
	value: unknown
): TicketThread<StaffTicket> | null => parseThread(value, parseStaffTicket);

/** The answer of GET /api/renown/tickets. */
export function parseOwnTickets(value: unknown): OwnTicketsAnswer | null {
	return isRecord(value) && Array.isArray(value.tickets)
		? {
				next: str(value.next),
				tickets: parsedList(value.tickets, parsePlayerTicket),
			}
		: null;
}

export function parseStaffTickets(value: unknown): StaffTicketsAnswer | null {
	if (
		!(isRecord(value) && Array.isArray(value.tickets) && isRecord(value.counts))
	) {
		return null;
	}
	const { answered, closed, guided, open } = value.counts;
	return {
		counts: {
			answered: nonNegativeInt(answered) ?? 0,
			closed: nonNegativeInt(closed) ?? 0,
			guided: nonNegativeInt(guided) ?? 0,
			open: nonNegativeInt(open) ?? 0,
		},
		next: str(value.next),
		tickets: parsedList(value.tickets, parseStaffTicket),
	};
}

export function parseSupportChat(value: unknown): SupportChatAnswer | null {
	if (!(isRecord(value) && typeof value.notifies === "boolean")) {
		return null;
	}
	if (value.chat === null) {
		return { chat: null, notifies: value.notifies };
	}
	const chat = parseTicketThread(value.chat);
	return chat && { chat, notifies: value.notifies };
}
