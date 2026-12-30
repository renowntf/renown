import { randomUUID } from "node:crypto";

import { Effect } from "effect";
import type { Db, Document, Filter } from "mongodb";

import { insertOnce } from "../lib/mongo-once";
import { notifyDb } from "../notification-store";
import { Database } from "../services/database";
import { findSteamIdForUserDb } from "../steam-account";
import { publishTicket } from "./ticket-events";
import {
	type IncomingFile,
	saveTicketFiles,
	TICKET_FILES,
} from "./ticket-files";
import {
	body,
	FIRST_TICKET,
	line,
	type StoredTicket,
	type StoredTicketMessage,
	subjectOf,
	type TicketFileRef,
	type TicketInput,
	type TicketSource,
	type TicketStatus,
	traceIdsIn,
} from "./ticket-model";
import { enqueueTicketNotice, TICKET_OUTBOX } from "./ticket-outbox";
import { latestPlaceOf } from "./ticket-place";

// The ticket store: numbered tickets, their messages, and the counter that
// numbers them. A ticket's messages are their own documents, so a reply is
// one insert and a thread reads in order. Staff answers and closes also
// queue a notice for the bot the player wrote to (ticket-outbox.ts) and a
// notification on the site. Every change is also published (ticket-events.ts),
// so the open pages of the player and of staff read the ticket again at once.

export const TICKETS = "renown_tickets";
export const TICKET_MESSAGES = "renown_ticket_messages";
/** /report's kept Discord files until the form is sent (discord/report-port.ts). */
export const TICKET_DRAFTS = "renown_ticket_drafts";
const COUNTERS = "renown_ticket_counter";

/** Tickets one list shows. */
export const LIST_MAX = 100;
/** Messages one thread shows: the newest ones. */
export const THREAD_MAX = 500;

export const ensureTicketIndexes = Effect.gen(function* () {
	const database = yield* Database;
	const indexes: [string, Document, Document?][] = [
		[TICKETS, { status: 1, updatedAt: -1 }],
		[TICKETS, { updatedAt: -1 }],
		[TICKETS, { steamId: 1, updatedAt: -1 }],
		[TICKETS, { userId: 1, updatedAt: -1 }],
		[TICKETS, { discordUserId: 1, updatedAt: -1 }],
		[TICKETS, { reportId: 1 }],
		[TICKET_MESSAGES, { ticket: 1, at: 1 }],
		[TICKET_FILES, { ticket: 1 }],
		[TICKET_OUTBOX, { channel: 1, deliveredAt: 1, at: 1 }],
		[TICKET_OUTBOX, { keepUntil: 1 }, { expireAfterSeconds: 0 }],
		[TICKET_DRAFTS, { expiresAt: 1 }, { expireAfterSeconds: 0 }],
	];
	const [, failed] = yield* Effect.partition(
		indexes.map(([name, keys, options]) =>
			database.run((db) => db.collection(name).createIndex(keys, options ?? {}))
		),
		(createIndex) => createIndex,
		{ concurrency: "unbounded" }
	);
	if (failed.length > 0) {
		yield* Effect.logWarning(
			`Renown could not create ${failed.length} ticket indexes`
		);
	}
});

async function nextNumber(db: Db): Promise<number> {
	const counter = await db
		.collection<{ _id: string; seq: number }>(COUNTERS)
		.findOneAndUpdate(
			{ _id: "ticket" },
			{ $inc: { seq: 1 } },
			{ returnDocument: "after", upsert: true }
		);
	return FIRST_TICKET + (counter?.seq ?? 1);
}

/** Opens a ticket with the report as its first message. */
export async function createTicket(
	db: Db,
	input: TicketInput,
	files: readonly (IncomingFile & { type: string })[],
	now: number
): Promise<StoredTicket> {
	const text = body(input.text);
	const steamId = input.steamId ?? null;
	const given = {
		map: line(input.map),
		server: line(input.server),
	};
	const place =
		!(given.server || given.map) && steamId
			? await latestPlaceOf(db, steamId, now)
			: null;
	const found = traceIdsIn(text);
	const at = new Date(now);
	const number = await nextNumber(db);
	const ticket: StoredTicket = {
		_id: number,
		category: line(input.category, 20),
		closedAt: null,
		createdAt: at,
		discordUserId: input.discordUserId ?? null,
		errorId: input.errorId ?? found.errorId,
		happenedAt: at,
		map: given.map ?? place?.map ?? null,
		matchId: input.matchId ?? found.matchId,
		messageCount: 1,
		placeFrom: given.server || given.map ? "reporter" : (place?.from ?? null),
		reporterName: line(input.reporterName, 64),
		reportId: input.reportId ?? found.reportId,
		server: given.server ?? place?.server ?? null,
		source: input.source,
		status: "open",
		steamId,
		subject: subjectOf(text),
		updatedAt: at,
		userId: input.userId ?? null,
		when: line(input.when),
	};
	await db.collection<StoredTicket>(TICKETS).insertOne(ticket);
	const refs = await saveTicketFiles(db, number, files, at);
	await insertMessage(db, number, {
		at,
		author: "player",
		files: refs,
		id: input.messageId,
		text,
	});
	publishTicket(ticket);
	return ticket;
}

/** Files that arrive after the report (Discord's), on its first message. */
export async function attachToReport(
	db: Db,
	number: number,
	files: readonly (IncomingFile & { type: string })[],
	now: number
): Promise<void> {
	const collection = db.collection<StoredTicketMessage>(TICKET_MESSAGES);
	const [first] = await collection
		.find({ ticket: number })
		.sort({ at: 1 })
		.limit(1)
		.toArray();
	if (!first || files.length === 0) {
		return;
	}
	const refs = await saveTicketFiles(db, number, files, new Date(now));
	await collection.updateOne(
		{ _id: first._id },
		{ $set: { files: [...first.files, ...refs] } }
	);
}

interface NewMessage {
	at: Date;
	author: StoredTicketMessage["author"];
	authorName?: string | null;
	files?: readonly TicketFileRef[];
	guide?: StoredTicketMessage["guide"];
	/** The sender's own id: sent again, it is the same message. */
	id?: string;
	text: string;
}

interface SavedMessage {
	/** It was stored before: this is a retry. */
	isRepeat: boolean;
	message: StoredTicketMessage;
}

export async function insertMessage(
	db: Db,
	ticket: number,
	input: NewMessage
): Promise<SavedMessage> {
	const collection = db.collection<StoredTicketMessage>(TICKET_MESSAGES);
	// The number is part of the id, so an id never finds another ticket's.
	const { _id, ...fields }: StoredTicketMessage = {
		_id: input.id ? `${ticket}-${input.id}` : randomUUID(),
		at: input.at,
		author: input.author,
		authorName: input.authorName ?? null,
		files: [...(input.files ?? [])],
		...(input.guide ? { guide: input.guide } : {}),
		text: body(input.text),
		ticket,
	};
	if (await insertOnce(collection, _id, fields)) {
		return { isRepeat: false, message: { _id, ...fields } };
	}
	const stored = await collection.findOne({ _id });
	return { isRepeat: true, message: stored ?? { _id, ...fields } };
}

/**
 * Puts a message on its ticket: the count, the status and the time. False
 * for a retry the ticket already counted. A retry after a write that stopped
 * halfway finishes it.
 */
export async function countMessage(
	db: Db,
	ticket: StoredTicket,
	saved: SavedMessage,
	status: TicketStatus,
	assistant = false
): Promise<boolean> {
	const { at } = saved.message;
	const result = await db.collection<StoredTicket>(TICKETS).updateOne(
		saved.isRepeat
			? { _id: ticket._id, updatedAt: { $lt: at } }
			: { _id: ticket._id },
		{
			$inc: { messageCount: 1 },
			$set: {
				assistant,
				closedAt: status === "closed" ? at : null,
				status,
				updatedAt: at,
			},
		}
	);
	return result.matchedCount > 0;
}

export async function readTicket(
	db: Db,
	number: number
): Promise<StoredTicket | null> {
	return await db.collection<StoredTicket>(TICKETS).findOne({ _id: number });
}

/** A ticket's thread, oldest first: its newest THREAD_MAX messages. */
export async function readMessages(
	db: Db,
	number: number
): Promise<StoredTicketMessage[]> {
	const newest = await db
		.collection<StoredTicketMessage>(TICKET_MESSAGES)
		.find({ ticket: number })
		.sort({ at: -1 })
		.limit(THREAD_MAX)
		.toArray();
	return newest.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Whose ticket a reader is: their site account and its Steam id. */
export interface TicketOwner {
	steamId?: string | null;
	userIds?: readonly unknown[];
}

export function ownsTicket(ticket: StoredTicket, owner: TicketOwner): boolean {
	if (owner.steamId && ticket.steamId === owner.steamId) {
		return true;
	}
	return (owner.userIds ?? []).some(
		(id) => ticket.userId !== null && String(id) === ticket.userId
	);
}

/** A player's tickets, newest change first: by Steam id and by account. */
export async function listOwnTickets(
	db: Db,
	owner: TicketOwner,
	only: Filter<StoredTicket> = {}
): Promise<StoredTicket[]> {
	const collection = db.collection<StoredTicket>(TICKETS);
	const lists = await Promise.all([
		owner.steamId
			? collection
					.find({ ...only, steamId: owner.steamId })
					.sort({ updatedAt: -1 })
					.limit(LIST_MAX)
					.toArray()
			: [],
		owner.userIds?.length
			? collection
					.find({ ...only, userId: { $in: owner.userIds.map(String) } })
					.sort({ updatedAt: -1 })
					.limit(LIST_MAX)
					.toArray()
			: [],
	]);
	const byNumber = new Map<number, StoredTicket>();
	for (const ticket of lists.flat()) {
		byNumber.set(ticket._id, ticket);
	}
	return [...byNumber.values()]
		.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
		.slice(0, LIST_MAX);
}

export interface StaffQuery {
	/** "active" is open and answered together. */
	status: TicketStatus | "active" | "all";
	source?: TicketSource;
	/** A ticket number, a Steam id or a report id. */
	q?: string;
}

/** The control room's list, newest change first. */
export async function listTickets(
	db: Db,
	query: StaffQuery
): Promise<{ tickets: StoredTicket[]; counts: Record<TicketStatus, number> }> {
	const filter: Filter<StoredTicket> = {};
	if (query.status === "active") {
		filter.status = { $in: ["open", "answered"] };
	} else if (query.status !== "all") {
		filter.status = query.status;
	}
	if (query.source) {
		filter.source = query.source;
	}
	const q = query.q?.trim().replace(/^#/, "") ?? "";
	if (/^\d{4,9}$/.test(q)) {
		filter._id = Number(q);
	} else if (/^7656119\d{10}$/.test(q)) {
		filter.steamId = q;
	} else if (/^R-[2-9A-Z]{8}$/i.test(q)) {
		filter.reportId = q.toUpperCase();
	} else if (/^\d{17,20}$/.test(q)) {
		filter.discordUserId = q;
	} else if (q) {
		// Not a number or an id: nothing matches, rather than everything.
		filter._id = -1;
	}
	const collection = db.collection<StoredTicket>(TICKETS);
	const [tickets, open, answered, closed] = await Promise.all([
		collection.find(filter).sort({ updatedAt: -1 }).limit(LIST_MAX).toArray(),
		collection.countDocuments({ status: "open" }),
		collection.countDocuments({ status: "answered" }),
		collection.countDocuments({ status: "closed" }),
	]);
	return { counts: { answered, closed, open }, tickets };
}

/** A player's reply: the ticket opens again for staff. */
export async function addPlayerMessage(
	db: Db,
	ticket: StoredTicket,
	text: string,
	files: readonly TicketFileRef[],
	now: number,
	id?: string
): Promise<StoredTicketMessage> {
	const saved = await insertMessage(db, ticket._id, {
		at: new Date(now),
		author: "player",
		files,
		id,
		text,
	});
	if (await countMessage(db, ticket, saved, "open")) {
		publishTicket(ticket);
	}
	return saved.message;
}

type NoticeKind = "reply" | "reply-closed" | "closed";

function noticeText(number: number, kind: NoticeKind, text: string) {
	if (kind === "closed") {
		return `Ticket #${number} was closed by Renown staff.`;
	}
	const closed = kind === "reply-closed" ? " and closed it" : "";
	return `Renown staff answered ticket #${number}${closed}:\n\n${text}`;
}

/**
 * Tells the player: on the site, and where they wrote when that was a bot.
 * Told again of the same answer (a retry), both keep the one they have.
 */
async function tellPlayer(
	db: Db,
	ticket: StoredTicket,
	kind: NoticeKind,
	text: string,
	siteUrl: string,
	at: Date,
	noticeId: string
): Promise<void> {
	const link = `/account/tickets/${ticket._id}`;
	// Steam may be connected since the ticket was opened.
	const steamId =
		ticket.steamId ??
		(ticket.userId ? await findSteamIdForUserDb(db, ticket.userId) : null);
	if (steamId) {
		await notifyDb(
			db,
			steamId,
			{
				body: kind === "closed" ? "It was closed." : text.slice(0, 180),
				dedupeKey: `ticket-${ticket._id}-${at.getTime()}`,
				kind: "announcement",
				link,
				pushBody:
					kind === "closed" ? undefined : "Open the ticket to read the answer.",
				title:
					kind === "closed"
						? `Ticket #${ticket._id} closed`
						: `Staff answered ticket #${ticket._id}`,
			},
			at
		);
	}
	const to =
		ticket.source === "discord"
			? ticket.discordUserId
			: ticket.source === "steam"
				? ticket.steamId
				: null;
	if (to && (ticket.source === "discord" || ticket.source === "steam")) {
		await enqueueTicketNotice(db, {
			channel: ticket.source,
			id: noticeId,
			link: `${siteUrl.replace(/\/+$/, "")}${link}`,
			text: noticeText(ticket._id, kind, text),
			ticket: ticket._id,
			to,
			at,
		});
	}
}

/** Staff answer: the ticket is answered (or closed), and the player is told. */
export async function addStaffMessage(
	db: Db,
	ticket: StoredTicket,
	input: { close: boolean; id?: string; staffName: string; text: string },
	siteUrl: string,
	now: number
): Promise<StoredTicketMessage> {
	const saved = await insertMessage(db, ticket._id, {
		at: new Date(now),
		author: "staff",
		authorName: input.staffName,
		id: input.id,
		text: input.text,
	});
	const { message } = saved;
	const status: TicketStatus = input.close ? "closed" : "answered";
	if (await countMessage(db, ticket, saved, status)) {
		publishTicket(ticket);
	}
	const kind = input.close ? "reply-closed" : "reply";
	await tellPlayer(
		db,
		ticket,
		kind,
		message.text,
		siteUrl,
		message.at,
		message._id
	);
	return message;
}

/** Staff close or reopen a ticket without a message. */
export async function setTicketStatus(
	db: Db,
	ticket: StoredTicket,
	status: TicketStatus,
	siteUrl: string,
	now: number
): Promise<void> {
	const at = new Date(now);
	await db.collection<StoredTicket>(TICKETS).updateOne(
		{ _id: ticket._id },
		{
			$set: {
				assistant: false,
				closedAt: status === "closed" ? at : null,
				status,
				updatedAt: at,
			},
		}
	);
	publishTicket(ticket);
	if (status === "closed" && ticket.status !== "closed") {
		const noticeId = `${ticket._id}-closed-${at.getTime()}`;
		await tellPlayer(db, ticket, "closed", "", siteUrl, at, noticeId);
	}
}
