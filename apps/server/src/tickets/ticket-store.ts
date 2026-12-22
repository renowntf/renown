import { randomUUID } from "node:crypto";

import { Effect } from "effect";
import type { Db, Document, Filter } from "mongodb";

import { notifyDb } from "../notification-store";
import { Database } from "../services/database";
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
// notification on the site.

export const TICKETS = "renown_tickets";
export const TICKET_MESSAGES = "renown_ticket_messages";
/** /report's kept Discord files until the form is sent (discord/report-port.ts). */
export const TICKET_DRAFTS = "renown_ticket_drafts";
const COUNTERS = "renown_ticket_counter";

/** Tickets one list shows. */
export const LIST_MAX = 100;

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
	await insertMessage(db, number, "player", null, text, refs, at);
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

async function insertMessage(
	db: Db,
	ticket: number,
	author: "player" | "staff",
	authorName: string | null,
	text: string,
	files: readonly TicketFileRef[],
	at: Date
): Promise<StoredTicketMessage> {
	const message: StoredTicketMessage = {
		_id: randomUUID(),
		at,
		author,
		authorName,
		files: [...files],
		text: body(text),
		ticket,
	};
	await db.collection<StoredTicketMessage>(TICKET_MESSAGES).insertOne(message);
	return message;
}

export async function readTicket(
	db: Db,
	number: number
): Promise<StoredTicket | null> {
	return await db.collection<StoredTicket>(TICKETS).findOne({ _id: number });
}

export async function readMessages(
	db: Db,
	number: number
): Promise<StoredTicketMessage[]> {
	return await db
		.collection<StoredTicketMessage>(TICKET_MESSAGES)
		.find({ ticket: number })
		.sort({ at: 1 })
		.limit(500)
		.toArray();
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
	owner: TicketOwner
): Promise<StoredTicket[]> {
	const collection = db.collection<StoredTicket>(TICKETS);
	const lists = await Promise.all([
		owner.steamId
			? collection
					.find({ steamId: owner.steamId })
					.sort({ updatedAt: -1 })
					.limit(LIST_MAX)
					.toArray()
			: [],
		owner.userIds?.length
			? collection
					.find({ userId: { $in: owner.userIds.map(String) } })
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
	now: number
): Promise<StoredTicketMessage> {
	const at = new Date(now);
	const message = await insertMessage(db, ticket._id, "player", null, text, files, at);
	await db.collection<StoredTicket>(TICKETS).updateOne(
		{ _id: ticket._id },
		{
			$inc: { messageCount: 1 },
			$set: { closedAt: null, status: "open", updatedAt: at },
		}
	);
	return message;
}

type NoticeKind = "reply" | "reply-closed" | "closed";

function noticeText(number: number, kind: NoticeKind, text: string) {
	if (kind === "closed") {
		return `Ticket #${number} was closed by Renown staff.`;
	}
	const closed = kind === "reply-closed" ? " and closed it" : "";
	return `Renown staff answered ticket #${number}${closed}:\n\n${text}`;
}

/** Tells the player: on the site, and where they wrote when that was a bot. */
async function tellPlayer(
	db: Db,
	ticket: StoredTicket,
	kind: NoticeKind,
	text: string,
	siteUrl: string,
	at: Date
): Promise<void> {
	const link = `/account/tickets/${ticket._id}`;
	if (ticket.steamId) {
		await notifyDb(
			db,
			ticket.steamId,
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
	input: { close: boolean; staffName: string; text: string },
	siteUrl: string,
	now: number
): Promise<StoredTicketMessage> {
	const at = new Date(now);
	const message = await insertMessage(
		db,
		ticket._id,
		"staff",
		input.staffName,
		input.text,
		[],
		at
	);
	const status: TicketStatus = input.close ? "closed" : "answered";
	await db.collection<StoredTicket>(TICKETS).updateOne(
		{ _id: ticket._id },
		{
			$inc: { messageCount: 1 },
			$set: { closedAt: input.close ? at : null, status, updatedAt: at },
		}
	);
	const kind = input.close ? "reply-closed" : "reply";
	await tellPlayer(db, ticket, kind, message.text, siteUrl, at);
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
				closedAt: status === "closed" ? at : null,
				status,
				updatedAt: at,
			},
		}
	);
	if (status === "closed" && ticket.status !== "closed") {
		await tellPlayer(db, ticket, "closed", "", siteUrl, at);
	}
}
