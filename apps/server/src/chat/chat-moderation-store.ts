import {
	CHAT_MOD_LIST_MAX,
	CHAT_MOD_LOG_KEEP_DAYS,
	CHAT_REPORT_KEEP_DAYS,
	CHAT_STANDING_EVENT,
	type ChatModAction,
	type ChatModAnswer,
	type ChatModLine,
	type ChatModLogEntry,
	type ChatMute,
	type ChatReport,
	type ChatReportReason,
	type ChatRole,
	type ChatStanding,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { COSMETIC_WALLETS, type StoredWallet } from "../bar-store";
import { publishEvent } from "../events";
import { upsertOnce } from "../lib/mongo-once";
import { withdrawNotification } from "../notification-store";
import { Database } from "../services/database";
import type { ChatStaff } from "./chat-staff";
import {
	chatNoticeKey,
	findChatLine,
	removeChatLine,
	type StoredChatLine,
	standingChatLineIds,
} from "./chat-store";

// Moderation of the global chat (game-data chat-moderation.ts): mutes and
// bans by Steam ID in `renown_chat_mutes`, one report per line in
// `renown_chat_reports`, and every staff action in `renown_chat_mod_log`
// with who did it and when, like the other admin histories.

export const CHAT_MUTES = "renown_chat_mutes";
export const CHAT_REPORTS = "renown_chat_reports";
export const CHAT_MOD_LOG = "renown_chat_mod_log";

const DAY_MS = 86_400_000;

type StaffMark = Pick<ChatStaff, "id" | "name">;

export interface StoredChatMute {
	/** The muted merc's Steam ID. */
	_id: string;
	at: Date;
	by: StaffMark;
	byRole: ChatRole;
	name: string;
	reason: string;
	/** When it ends; null is a ban. MongoDB removes an ended mute. */
	until: Date | null;
}

interface StoredChatReport {
	/** The reported line's id. */
	_id: string;
	at: Date;
	closedAt?: Date;
	closedBy?: StaffMark;
	keepUntil: Date;
	lastAt: Date;
	line: ChatModLine;
	note?: string;
	reasons: ChatReportReason[];
	/** Steam IDs of the mercs who reported it. Never sent to a browser. */
	reporters: string[];
	status: "open" | "closed";
}

interface StoredChatModLog {
	_id: string;
	action: ChatModAction;
	at: Date;
	by: StaffMark;
	keepUntil: Date;
	line: ChatModLine | null;
	minutes: number | null;
	reason: string;
	target: { name: string; steamId: string } | null;
}

const mutes = (db: Db) => db.collection<StoredChatMute>(CHAT_MUTES);
const reports = (db: Db) => db.collection<StoredChatReport>(CHAT_REPORTS);
const log = (db: Db) => db.collection<StoredChatModLog>(CHAT_MOD_LOG);

const markOf = (by: ChatStaff): StaffMark => ({ id: by.id, name: by.name });

/** A line as a report and the log keep it. */
function modLineOf(line: StoredChatLine): ChatModLine {
	return {
		at: line.at.toISOString(),
		id: line._id,
		name: line.author?.name ?? null,
		steamId: line.author?.steamId ?? null,
		text: line.text,
	};
}

/** The mute as the muted merc sees it: the role, never the staff name. */
export function publicChatMute(doc: StoredChatMute): ChatMute {
	return {
		by: doc.byRole === "mod" ? "Moderator" : "Admin",
		reason: doc.reason,
		until: doc.until ? doc.until.toISOString() : null,
	};
}

function inForce(doc: StoredChatMute, now: Date): boolean {
	return doc.until === null || doc.until.getTime() > now.getTime();
}

/** The mute or ban a merc is under now, or null. */
export async function readChatMute(
	db: Db,
	steamId: string,
	now: Date
): Promise<StoredChatMute | null> {
	const doc = await mutes(db).findOne({ _id: steamId });
	return doc && inForce(doc, now) ? doc : null;
}

/** A mute or ban as staff see it: with which of them gave it. */
function standingOf(doc: StoredChatMute): ChatStanding {
	return {
		at: doc.at.toISOString(),
		by: doc.by.name || publicChatMute(doc).by,
		name: doc.name,
		reason: doc.reason,
		steamId: doc._id,
		until: doc.until ? doc.until.toISOString() : null,
	};
}

/**
 * The standing in force that a new mute of `minutes` would shorten, or null.
 * `over` is the `at` of the one the moderator saw and means to replace.
 */
export async function shortenedChatMute(
	db: Db,
	mute: { minutes: number | null; over?: string; steamId: string },
	now: Date
): Promise<ChatStanding | null> {
	const doc = await readChatMute(db, mute.steamId, now);
	if (!doc || mute.minutes === null) {
		return null;
	}
	const end = now.getTime() + mute.minutes * 60_000;
	const shorter = doc.until === null || doc.until.getTime() > end;
	return shorter && mute.over !== doc.at.toISOString() ? standingOf(doc) : null;
}

async function record(
	db: Db,
	by: ChatStaff,
	now: Date,
	entry: Pick<StoredChatModLog, "action"> &
		Partial<Pick<StoredChatModLog, "line" | "minutes" | "reason" | "target">>
): Promise<void> {
	await log(db).insertOne({
		_id: crypto.randomUUID(),
		action: entry.action,
		at: now,
		by: markOf(by),
		keepUntil: new Date(now.getTime() + CHAT_MOD_LOG_KEEP_DAYS * DAY_MS),
		line: entry.line ?? null,
		minutes: entry.minutes ?? null,
		reason: entry.reason ?? "",
		target: entry.target ?? null,
	});
}

/** Tells the merc's own open chats that their standing changed. */
function publishStanding(steamId: string, mute: ChatMute | null): void {
	publishEvent(`chat:${steamId}`, CHAT_STANDING_EVENT, { mute });
}

/** Mutes a merc for `minutes`, or bans them from chat with null. */
export async function setChatMute(
	db: Db,
	target: { name: string; steamId: string },
	minutes: number | null,
	reason: string,
	by: ChatStaff,
	now: Date
): Promise<ChatMute> {
	const doc: StoredChatMute = {
		_id: target.steamId,
		at: now,
		by: markOf(by),
		byRole: by.role,
		name: target.name,
		reason,
		until: minutes === null ? null : new Date(now.getTime() + minutes * 60_000),
	};
	const { _id, ...fields } = doc;
	await upsertOnce(() =>
		mutes(db).updateOne({ _id }, { $set: fields }, { upsert: true })
	);
	// The words on their custom title go too; they can write new ones when the
	// mute is over (custom-title-store.ts).
	const wallets = db.collection<StoredWallet>(COSMETIC_WALLETS);
	await wallets.updateOne(
		{ _id },
		{ $set: { titleText: null, updatedAt: now } }
	);
	await record(db, by, now, {
		action: minutes === null ? "ban" : "mute",
		minutes,
		reason,
		target,
	});
	const mute = publicChatMute(doc);
	publishStanding(target.steamId, mute);
	return mute;
}

/** Whether another mute or ban stands now than the one a page showed, made
 * `at`. */
export async function isAnotherMute(
	db: Db,
	steamId: string,
	at: string | undefined
): Promise<boolean> {
	if (at === undefined) {
		return false;
	}
	const doc = await mutes(db).findOne({ _id: steamId });
	return doc ? doc.at.toISOString() !== at : false;
}

/** Lifts a mute or ban. False when the merc had none. */
export async function liftChatMute(
	db: Db,
	steamId: string,
	by: ChatStaff,
	now: Date
): Promise<boolean> {
	const doc = await mutes(db).findOne({ _id: steamId });
	if (!doc) {
		return false;
	}
	await mutes(db).deleteOne({ _id: steamId });
	await record(db, by, now, {
		action: "lift",
		reason: doc.reason,
		target: { name: doc.name, steamId },
	});
	publishStanding(steamId, null);
	return true;
}

/**
 * Files a merc's report of a line: one report per line, however many mercs
 * send it, and the same merc counts once. A closed report stays closed.
 */
export async function reportChatLine(
	db: Db,
	line: StoredChatLine,
	report: { note: string; reason: ChatReportReason; reporter: string },
	now: Date
): Promise<void> {
	await upsertOnce(() =>
		reports(db).updateOne(
			{ _id: line._id },
			{
				$addToSet: { reasons: report.reason, reporters: report.reporter },
				$set: { lastAt: now, ...(report.note ? { note: report.note } : {}) },
				$setOnInsert: {
					at: now,
					keepUntil: new Date(now.getTime() + CHAT_REPORT_KEEP_DAYS * DAY_MS),
					line: modLineOf(line),
					status: "open",
				},
			},
			{ upsert: true }
		)
	);
}

async function closeReport(
	db: Db,
	lineId: string,
	by: ChatStaff,
	now: Date
): Promise<StoredChatReport | null> {
	const open = await reports(db).findOne({ _id: lineId, status: "open" });
	if (!open) {
		return null;
	}
	await reports(db).updateOne(
		{ _id: lineId, status: "open" },
		{ $set: { closedAt: now, closedBy: markOf(by), status: "closed" } }
	);
	return open;
}

/** Closes a report with no action on the line. False when none was open. */
export async function closeChatReport(
	db: Db,
	lineId: string,
	by: ChatStaff,
	now: Date
): Promise<boolean> {
	const closed = await closeReport(db, lineId, by, now);
	if (!closed) {
		return false;
	}
	await record(db, by, now, {
		action: "close_report",
		line: closed.line,
		target:
			closed.line.steamId && closed.line.name
				? { name: closed.line.name, steamId: closed.line.steamId }
				: null,
	});
	return true;
}

/**
 * Removes a line for everyone, its words in replies and in the notices about
 * it too, keeps what it said in the log, and closes its report. False when
 * the line is not there.
 */
export async function deleteChatLine(
	db: Db,
	lineId: string,
	reason: string,
	by: ChatStaff,
	now: Date
): Promise<boolean> {
	const line = await findChatLine(db, lineId);
	if (!(line && (await removeChatLine(db, lineId)))) {
		return false;
	}
	for (const steamId of line.notified ?? line.mentions) {
		await withdrawNotification(db, steamId, chatNoticeKey(lineId));
	}
	await record(db, by, now, {
		action: "delete",
		line: modLineOf(line),
		reason,
		target: line.author
			? { name: line.author.name, steamId: line.author.steamId }
			: null,
	});
	await closeReport(db, lineId, by, now);
	return true;
}

function publicLogEntry(doc: StoredChatModLog): ChatModLogEntry {
	return {
		action: doc.action,
		at: doc.at.toISOString(),
		by: doc.by,
		id: doc._id,
		line: doc.line,
		minutes: doc.minutes,
		reason: doc.reason,
		target: doc.target,
	};
}

/** The staff view: reports that wait, mutes in force and the last actions. */
export async function readChatMod(db: Db, now: Date): Promise<ChatModAnswer> {
	const [openReports, muteDocs, logDocs] = await Promise.all([
		reports(db)
			.find({ status: "open" })
			.sort({ lastAt: -1 })
			.limit(CHAT_MOD_LIST_MAX)
			.toArray(),
		mutes(db).find({}).sort({ at: -1 }).limit(CHAT_MOD_LIST_MAX).toArray(),
		log(db).find({}).sort({ at: -1 }).limit(CHAT_MOD_LIST_MAX).toArray(),
	]);
	const standing = await standingChatLineIds(
		db,
		openReports.map((doc) => doc._id)
	);
	// By the writers, not from the list above: that one stops at the newest.
	const writers = new Map(
		(
			await mutes(db)
				.find({
					_id: { $in: openReports.flatMap((doc) => doc.line.steamId ?? []) },
				})
				.limit(CHAT_MOD_LIST_MAX)
				.toArray()
		)
			.filter((doc) => inForce(doc, now))
			.map((doc) => [doc._id, standingOf(doc)] as const)
	);
	return {
		log: logDocs.map(publicLogEntry),
		mutes: muteDocs.filter((doc) => inForce(doc, now)).map(standingOf),
		reports: openReports.map((doc): ChatReport => {
			const writer = writers.get(doc.line.steamId ?? "");
			return {
				at: doc.at.toISOString(),
				id: doc._id,
				line: doc.line,
				lineStanding: standing.has(doc._id),
				note: doc.note ?? "",
				reasons: doc.reasons ?? [],
				reporters: doc.reporters?.length ?? 1,
				...(writer ? { writer } : {}),
			};
		}),
	};
}

export const ensureChatModerationIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database.run(async (db) => {
		await mutes(db).createIndex({ until: 1 }, { expireAfterSeconds: 0 });
		await reports(db).createIndex({ keepUntil: 1 }, { expireAfterSeconds: 0 });
		await reports(db).createIndex({ status: 1, lastAt: -1 });
		await log(db).createIndex({ keepUntil: 1 }, { expireAfterSeconds: 0 });
		await log(db).createIndex({ at: -1 });
	});
}).pipe(Effect.ignore);
