import { randomUUID } from "node:crypto";

import { Effect } from "effect";
import type { Db, Document } from "mongodb";

import { insertOnce } from "../lib/mongo-once";
import { Database } from "../services/database";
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
	type TicketStatus,
	traceIdsIn,
} from "./ticket-model";
import { TICKET_OUTBOX } from "./ticket-outbox";
import { latestPlaceOf } from "./ticket-place";
import { notifyStaffOfTicket, type TicketNews } from "./ticket-staff";

// The ticket store: numbered tickets, their messages, and the counter that
// numbers them. A ticket's messages are their own documents, so a reply is
// one insert and a thread reads in order. Every change is also published
// (ticket-events.ts), so the open pages of the player and of staff read the
// ticket again at once. The lists are in ticket-reads.ts, and what staff do in
// ticket-answers.ts.

export const TICKETS = "renown_tickets";
export const TICKET_MESSAGES = "renown_ticket_messages";
/** /report's kept Discord files until the form is sent (discord/report-port.ts). */
export const TICKET_DRAFTS = "renown_ticket_drafts";
const COUNTERS = "renown_ticket_counter";

/** Staff hear of one ticket once in this time, until they answer it. */
const STAFF_TOLD_MS = 60 * 60_000;

/** Messages one thread shows: the newest ones. */
export const THREAD_MAX = 500;

export const ensureTicketIndexes = Effect.gen(function* () {
	const database = yield* Database;
	const indexes: [string, Document, Document?][] = [
		[TICKETS, { status: 1, updatedAt: -1, _id: -1 }],
		[TICKETS, { updatedAt: -1, _id: -1 }],
		[TICKETS, { steamId: 1, updatedAt: -1, _id: -1 }],
		[TICKETS, { userId: 1, updatedAt: -1, _id: -1 }],
		[TICKETS, { discordUserId: 1, updatedAt: -1, _id: -1 }],
		[TICKETS, { reportId: 1 }],
		[
			TICKETS,
			{ sentId: 1, userId: 1 },
			{
				partialFilterExpression: { sentId: { $type: "string" } },
				unique: true,
			},
		],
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

/**
 * Tells staff that a player waits for them, once an hour for each ticket. It
 * never fails what the player did.
 */
export async function tellStaff(
	db: Db,
	ticket: StoredTicket,
	news: TicketNews,
	now: number
): Promise<void> {
	try {
		const isTold = await db.collection<StoredTicket>(TICKETS).updateOne(
			{
				$or: [
					{ staffToldAt: null },
					{ staffToldAt: { $lt: new Date(now - STAFF_TOLD_MS) } },
				],
				_id: ticket._id,
			},
			{ $set: { staffToldAt: new Date(now) } }
		);
		if (isTold.matchedCount === 1) {
			await notifyStaffOfTicket(db, ticket, news, new Date(now));
		}
	} catch (error) {
		console.warn(`Renown could not tell staff of #${ticket._id}`, error);
	}
}

/** Opens a ticket with the report as its first message, and tells staff. */
export async function createTicket(
	db: Db,
	input: TicketInput,
	files: readonly (IncomingFile & { type: string })[],
	now: number
): Promise<StoredTicket> {
	const ticket = await storeTicket(db, input, files, now);
	await tellStaff(db, ticket, "new", now);
	return ticket;
}

/** Opens a ticket. Staff are not told: the guide may answer it. */
export async function storeTicket(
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
		...(input.sentId ? { sentId: input.sentId } : {}),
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

/**
 * Files that arrive after the report (Discord's), on its first message, and a
 * line in it for each that could not be kept.
 */
export async function attachToReport(
	db: Db,
	number: number,
	files: readonly (IncomingFile & { type: string })[],
	now: number,
	missing: readonly string[] = []
): Promise<void> {
	const collection = db.collection<StoredTicketMessage>(TICKET_MESSAGES);
	const [first] = await collection
		.find({ ticket: number })
		.sort({ at: 1 })
		.limit(1)
		.toArray();
	if (!first || files.length + missing.length === 0) {
		return;
	}
	const refs = await saveTicketFiles(db, number, files, new Date(now));
	await collection.updateOne(
		{ _id: first._id },
		{
			$set: {
				files: [...first.files, ...refs],
				text: [first.text, ...missing].join("\n\n"),
			},
		}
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
	const result = await db
		.collection<StoredTicket>(TICKETS)
		.updateOne(
			saved.isRepeat
				? { _id: ticket._id, updatedAt: { $lt: at } }
				: { _id: ticket._id },
			{
				$inc: { messageCount: 1 },
				$set: {
					assistant,
					closedAt: status === "closed" ? at : null,
					// Staff answered: they hear of the player's next message.
					...(status === "open" ? {} : { staffToldAt: null }),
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

/** A player's reply: the ticket opens again, and staff are told. */
export async function addPlayerMessage(
	db: Db,
	ticket: StoredTicket,
	text: string,
	files: readonly TicketFileRef[],
	now: number,
	id?: string
): Promise<StoredTicketMessage> {
	const { isNew, message } = await storePlayerMessage(
		db,
		ticket,
		text,
		files,
		now,
		id
	);
	if (isNew) {
		await tellStaff(db, ticket, "message", now);
	}
	return message;
}

/** A player's reply, `isNew` unless it is a retry. Staff are not told. */
export async function storePlayerMessage(
	db: Db,
	ticket: StoredTicket,
	text: string,
	files: readonly TicketFileRef[],
	now: number,
	id?: string
): Promise<{ isNew: boolean; message: StoredTicketMessage }> {
	const saved = await insertMessage(db, ticket._id, {
		at: new Date(now),
		author: "player",
		files,
		id,
		text,
	});
	const isNew = await countMessage(db, ticket, saved, "open");
	if (isNew) {
		publishTicket(ticket);
	}
	return { isNew, message: saved.message };
}
