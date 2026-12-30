import {
	CHAT_EVENTS,
	CHAT_KEEP_DAYS,
	CHAT_PAGE_SIZE,
	CHAT_REMOVED_QUOTE,
	type ChatAuthor,
	type ChatBadges,
	type ChatLine,
	type ChatReply,
	type ChatSource,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { publishEvent } from "../events";
import { Database } from "../services/database";

// The global chat's lines (rules in game-data chat.ts). One document per
// line in `renown_chat_lines`; MongoDB removes it at `keepUntil`, 14 days
// on. Ids sort by time, so "after" and "before" are plain comparisons. Each
// new line is published on the topic `chat`, a removed one too.

export const CHAT_LINES = "renown_chat_lines";

const KEEP_MS = CHAT_KEEP_DAYS * 86_400_000;

/**
 * How the writer's own server draws them in chat, for the other game servers
 * to draw the line the same way: "RRGGBB" colours and the title they wear.
 */
export interface ChatLook {
	nameColor?: string | undefined;
	/** The second half of the name, for a two-colour paint. */
	nameColor2?: string | undefined;
	title?: string | undefined;
	titleColor?: string | undefined;
}

/** A line for a game server: the public one, with its writer's look. */
export type ChatLineWithLook = ChatLine & { look?: ChatLook | undefined };

export interface StoredChatLine {
	_id: string;
	at: Date;
	author: ChatAuthor | null;
	badges: ChatBadges | null;
	keepUntil: Date;
	kind: ChatLine["kind"];
	/** On a `!g` line only; for the game servers, never sent to the site. */
	look?: ChatLook;
	mentions: string[];
	/** Steam IDs of the mercs a notice about the line went to; never sent. */
	notified?: string[];
	replyTo: ChatReply | null;
	source: ChatSource;
	system: ChatLine["system"];
	text: string;
}

export type NewChatLine = Omit<StoredChatLine, "_id" | "at" | "keepUntil">;

let lastMs = 0;
let sequence = 0;

/** A new line id: 13 digits of ms and 4 of order, so ids sort by time. */
export function nextChatId(now: number): string {
	if (now > lastMs) {
		lastMs = now;
		sequence = 0;
	} else {
		sequence += 1;
		if (sequence > 9999) {
			lastMs += 1;
			sequence = 0;
		}
	}
	return `${String(lastMs).padStart(13, "0")}${String(sequence).padStart(4, "0")}`;
}

export function publicChatLine(doc: StoredChatLine): ChatLine {
	return {
		at: doc.at.toISOString(),
		author: doc.author,
		badges: doc.badges,
		id: doc._id,
		kind: doc.kind,
		mentions: doc.mentions ?? [],
		replyTo: doc.replyTo ?? null,
		source: doc.source,
		system: doc.system ?? null,
		text: doc.text,
	};
}

/** The event key of the notices about a line: one per line and merc. */
export function chatNoticeKey(lineId: string): string {
	return `chat_mention:${lineId}`;
}

function lines(db: Db) {
	return db.collection<StoredChatLine>(CHAT_LINES);
}

/** Writes a line and pushes it to everyone following `chat`. */
export async function insertChatLine(
	db: Db,
	line: NewChatLine,
	now: Date
): Promise<ChatLine> {
	const doc: StoredChatLine = {
		...line,
		_id: nextChatId(now.getTime()),
		at: now,
		keepUntil: new Date(now.getTime() + KEEP_MS),
	};
	await lines(db).insertOne(doc);
	const answer = publicChatLine(doc);
	publishEvent("chat", CHAT_EVENTS.line, answer);
	return answer;
}

/** The newest lines before `before` (or the newest of all), oldest first. */
export async function readChatPage(
	db: Db,
	before: string | null,
	limit = CHAT_PAGE_SIZE
): Promise<{ hasOlder: boolean; lines: ChatLine[] }> {
	const found = await lines(db)
		.find(before ? { _id: { $lt: before } } : {})
		.sort({ _id: -1 })
		.limit(limit + 1)
		.toArray();
	return {
		hasOlder: found.length > limit,
		lines: found.slice(0, limit).reverse().map(publicChatLine),
	};
}

/**
 * Lines after `after`, oldest first, leaving out one server's own and every
 * server's match chat (`local`), which is for the site only. `last` is the
 * newest id looked at, the left-out lines too, so the next read starts after
 * them.
 */
export async function readChatAfter(
	db: Db,
	after: string,
	exceptServerId: string,
	limit: number
): Promise<{ last: string; lines: ChatLineWithLook[] }> {
	const found = await lines(db)
		.find({ _id: { $gt: after } })
		.sort({ _id: 1 })
		.limit(limit)
		.toArray();
	return {
		last: found.at(-1)?._id ?? after,
		lines: found
			.filter(
				(doc) =>
					!(
						doc.source.kind === "server" &&
						(doc.source.serverId === exceptServerId ||
							doc.source.local === true)
					)
			)
			.map((doc) => ({ ...publicChatLine(doc), look: doc.look })),
	};
}

export async function findChatLine(
	db: Db,
	id: string
): Promise<StoredChatLine | null> {
	return (await lines(db).findOne({ _id: id })) ?? null;
}

/** The newest line of one merc, or null. */
export async function findLastLineOf(
	db: Db,
	steamId: string
): Promise<StoredChatLine | null> {
	const [doc] = await lines(db)
		.find({ "author.steamId": steamId })
		.sort({ _id: -1 })
		.limit(1)
		.toArray();
	return doc ?? null;
}

/** Which of these lines are still in the chat. */
export async function standingChatLineIds(
	db: Db,
	ids: readonly string[]
): Promise<Set<string>> {
	if (ids.length === 0) {
		return new Set();
	}
	const found = await lines(db)
		.find({ _id: { $in: [...ids] } })
		.limit(ids.length)
		.toArray();
	return new Set(found.map((doc) => doc._id));
}

/**
 * Removes a line and tells the open chats. True when it was there. The
 * replies that quote it lose its words first, so a removal that fails on the
 * way can be asked for again.
 */
export async function removeChatLine(db: Db, id: string): Promise<boolean> {
	const replies = await lines(db).find({ "replyTo.id": id }).toArray();
	for (const reply of replies) {
		await lines(db).updateOne(
			{ _id: reply._id },
			{ $set: { "replyTo.quote": CHAT_REMOVED_QUOTE } }
		);
	}
	const removed = await lines(db).deleteOne({ _id: id });
	if (removed.deletedCount !== 1) {
		return false;
	}
	publishEvent("chat", CHAT_EVENTS.removed, { id });
	return true;
}

/**
 * The id a game server starts reading after: the newest line, or an id
 * just before `now` while the chat is empty, so every later line is after it.
 */
export async function chatStartId(db: Db, now: number): Promise<string> {
	const [doc] = await lines(db).find({}).sort({ _id: -1 }).limit(1).toArray();
	const before = `${String(now - 1).padStart(13, "0")}9999`;
	return doc && doc._id > before ? doc._id : before;
}

export const ensureChatIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database.run(async (db) => {
		await lines(db).createIndex({ keepUntil: 1 }, { expireAfterSeconds: 0 });
		await lines(db).createIndex({ "author.steamId": 1, _id: -1 });
		await lines(db).createIndex({ "replyTo.id": 1 });
	});
}).pipe(Effect.ignore);
