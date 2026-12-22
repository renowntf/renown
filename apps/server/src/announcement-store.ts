import {
	ANNOUNCEMENT_BODY_MAX,
	ANNOUNCEMENT_LIVE_MAX,
	type Announcement,
	type AnnouncementAudience,
	type AnnouncementDraft,
	type AnnouncementSeverity,
	announcementDraftProblem,
	announcementShowsOn,
	NOTIFICATION_TITLE_MAX,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { isFresh } from "./lib/fresh";
import { upsertOnce } from "./lib/mongo-once";
import { Database } from "./services/database";

// Announcements: what an admin writes for everyone, shown as a banner and a
// list entry on the site and as a HUD notice and chat line on the game
// servers. The shapes and the draft check are in `@renown/game-data`
// (notifications.ts).
//
// `renown_announcements` keeps every one, also after it was taken down:
// taking one down sets its end to now. `liveUntil` is its end, or a date far
// off for one that runs until taken down, so a live one is found with one
// range. `renown_announcement_marks` holds what each merc read or dismissed,
// one document per merc and announcement.

export const ANNOUNCEMENTS = "renown_announcements";
export const ANNOUNCEMENT_MARKS = "renown_announcement_marks";

/** The end of an announcement that runs until an admin takes it down. */
const FOREVER = new Date("9999-12-31T00:00:00.000Z");
/** How long a merc's read or dismiss mark is kept. */
const MARK_KEEP_MS = 400 * 86_400_000;
/** The most announcements the admin list reads. */
const ADMIN_LIST_MAX = 200;
/** The most live announcements read at once; far above the live limit. */
const LIVE_READ_MAX = 50;

export interface StoredAnnouncement {
	_id: string;
	audience: AnnouncementAudience;
	body: string;
	createdAt: Date;
	createdBy: string;
	endsAt: Date | null;
	link: string | null;
	liveUntil: Date;
	/** When it was sent to browsers (push/push-send.ts): once, never again. */
	pushedAt?: Date | null;
	severity: AnnouncementSeverity;
	startsAt: Date;
	title: string;
	updatedAt: Date;
}

export interface StoredAnnouncementMark {
	_id: string;
	announcementId: string;
	dismissedAt: Date | null;
	keepUntil: Date;
	/** The merc's Steam ID, or `user:<id>` for an account without one. */
	owner: string;
	readAt: Date | null;
}

export type AnnouncementRefusal = { error: string; status: 400 | 404 | 409 };

export function publicAnnouncement(doc: StoredAnnouncement): Announcement {
	return {
		audience: doc.audience,
		body: doc.body,
		createdAt: doc.createdAt.toISOString(),
		createdBy: doc.createdBy,
		endsAt: doc.endsAt ? doc.endsAt.toISOString() : null,
		id: doc._id,
		link: doc.link,
		severity: doc.severity,
		startsAt: doc.startsAt.toISOString(),
		title: doc.title,
	};
}

/** Newest first: the later start, then the later write. */
function newestFirst(a: StoredAnnouncement, b: StoredAnnouncement): number {
	return (
		b.startsAt.getTime() - a.startsAt.getTime() ||
		b.createdAt.getTime() - a.createdAt.getTime()
	);
}

/** Every announcement live now for a place, newest first. */
export async function readLiveAnnouncements(
	db: Db,
	now: Date,
	place: "game" | "site"
): Promise<Announcement[]> {
	const docs = await db
		.collection<StoredAnnouncement>(ANNOUNCEMENTS)
		.find({ liveUntil: { $gt: now }, startsAt: { $lte: now } })
		.limit(LIVE_READ_MAX)
		.toArray();
	return docs
		.sort(newestFirst)
		.map(publicAnnouncement)
		.filter((announcement) => announcementShowsOn(announcement, place));
}

/** Every announcement, newest first, for the admin page. */
export async function readAllAnnouncements(db: Db): Promise<Announcement[]> {
	const docs = await db
		.collection<StoredAnnouncement>(ANNOUNCEMENTS)
		.find({})
		.sort({ createdAt: -1 })
		.limit(ADMIN_LIST_MAX)
		.toArray();
	return docs.map(publicAnnouncement);
}

/**
 * The most announcements live at one moment of a window, besides `except`.
 * The most overlap starts at the start of one of them, so only those moments
 * are counted.
 */
async function mostLiveDuring(
	db: Db,
	start: Date,
	end: Date,
	except: string | null
): Promise<number> {
	const others = (
		await db
			.collection<StoredAnnouncement>(ANNOUNCEMENTS)
			.find({ liveUntil: { $gt: start }, startsAt: { $lt: end } })
			.limit(LIVE_READ_MAX * 4)
			.toArray()
	).filter((doc) => doc._id !== except && doc.startsAt < doc.liveUntil);
	const moments = [
		start,
		...others.map((doc) => doc.startsAt).filter((at) => at > start && at < end),
	];
	let most = 0;
	for (const at of moments) {
		const live = others.filter(
			(doc) => doc.startsAt <= at && at < doc.liveUntil
		);
		most = Math.max(most, live.length);
	}
	return most;
}

function liveLimitProblem(): string {
	return `${ANNOUNCEMENT_LIVE_MAX} announcements are live then already. Take one down or pick other times.`;
}

/** A draft as it is stored: a missing start is now. */
function storedFields(draft: AnnouncementDraft, now: Date) {
	const startsAt = draft.startsAt ? new Date(draft.startsAt) : now;
	const endsAt = draft.endsAt ? new Date(draft.endsAt) : null;
	return {
		audience: draft.audience,
		body: draft.body.trim().slice(0, ANNOUNCEMENT_BODY_MAX),
		endsAt,
		link: draft.link?.trim() || null,
		liveUntil: endsAt ?? FOREVER,
		severity: draft.severity,
		startsAt,
		title: draft.title.trim().slice(0, NOTIFICATION_TITLE_MAX),
	};
}

/** Checks a draft, its times and the live limit. Null when it is fine. */
async function draftRefusal(
	db: Db,
	draft: AnnouncementDraft,
	now: Date,
	except: string | null
): Promise<AnnouncementRefusal | null> {
	const problem = announcementDraftProblem(draft);
	if (problem) {
		return { error: problem, status: 400 };
	}
	const fields = storedFields(draft, now);
	if (fields.endsAt && fields.endsAt.getTime() <= fields.startsAt.getTime()) {
		return { error: "It must end after it starts.", status: 400 };
	}
	// An end in the past never shows: no limit to keep.
	if (fields.liveUntil.getTime() <= now.getTime()) {
		return null;
	}
	const most = await mostLiveDuring(
		db,
		fields.startsAt,
		fields.liveUntil,
		except
	);
	return most >= ANNOUNCEMENT_LIVE_MAX
		? { error: liveLimitProblem(), status: 409 }
		: null;
}

/** Writes a new announcement, or says why not. */
export async function createAnnouncement(
	db: Db,
	draft: AnnouncementDraft,
	createdBy: string,
	now: Date
): Promise<AnnouncementRefusal | { announcement: Announcement }> {
	const refusal = await draftRefusal(db, draft, now, null);
	if (refusal) {
		return refusal;
	}
	const doc: StoredAnnouncement = {
		_id: crypto.randomUUID(),
		...storedFields(draft, now),
		createdAt: now,
		createdBy,
		pushedAt: null,
		updatedAt: now,
	};
	await db.collection<StoredAnnouncement>(ANNOUNCEMENTS).insertOne(doc);
	return { announcement: publicAnnouncement(doc) };
}

/** The draft an announcement was made from, for a change to start from. */
function draftOf(doc: StoredAnnouncement): AnnouncementDraft {
	return {
		audience: doc.audience,
		body: doc.body,
		endsAt: doc.endsAt ? doc.endsAt.toISOString() : null,
		link: doc.link,
		severity: doc.severity,
		startsAt: doc.startsAt.toISOString(),
		title: doc.title,
	};
}

/** Changes the fields given of an announcement, or says why not. */
export async function updateAnnouncement(
	db: Db,
	id: string,
	changes: Partial<AnnouncementDraft>,
	now: Date
): Promise<AnnouncementRefusal | { announcement: Announcement }> {
	const collection = db.collection<StoredAnnouncement>(ANNOUNCEMENTS);
	const current = await collection.findOne({ _id: id });
	if (!current) {
		return { error: "No announcement has this id", status: 404 };
	}
	const draft: AnnouncementDraft = { ...draftOf(current), ...changes };
	const refusal = await draftRefusal(db, draft, now, id);
	if (refusal) {
		return refusal;
	}
	const fields = storedFields(draft, now);
	await collection.updateOne(
		{ _id: id },
		{ $set: { ...fields, updatedAt: now } }
	);
	return {
		announcement: publicAnnouncement({ ...current, ...fields, updatedAt: now }),
	};
}

/** Takes an announcement down: it ends now, and the record stays. */
export async function takeDownAnnouncement(
	db: Db,
	id: string,
	now: Date
): Promise<AnnouncementRefusal | { announcement: Announcement }> {
	const collection = db.collection<StoredAnnouncement>(ANNOUNCEMENTS);
	const current = await collection.findOne({ _id: id });
	if (!current) {
		return { error: "No announcement has this id", status: 404 };
	}
	if (current.liveUntil.getTime() <= now.getTime()) {
		return { announcement: publicAnnouncement(current) };
	}
	const fields = { endsAt: now, liveUntil: now, updatedAt: now };
	await collection.updateOne({ _id: id }, { $set: fields });
	return { announcement: publicAnnouncement({ ...current, ...fields }) };
}

/** True for the one caller that may send this announcement to browsers. */
export async function claimAnnouncementPush(
	db: Db,
	id: string,
	now: Date
): Promise<boolean> {
	const claimed = await db
		.collection<StoredAnnouncement>(ANNOUNCEMENTS)
		.updateOne({ _id: id, pushedAt: null }, { $set: { pushedAt: now } });
	return claimed.modifiedCount === 1;
}

/** A merc's marks on these announcements, by announcement id. */
export async function readAnnouncementMarks(
	db: Db,
	owner: string,
	ids: readonly string[]
): Promise<Map<string, StoredAnnouncementMark>> {
	if (ids.length === 0) {
		return new Map();
	}
	const marks = await db
		.collection<StoredAnnouncementMark>(ANNOUNCEMENT_MARKS)
		.find({ announcementId: { $in: [...ids] }, owner })
		.limit(ids.length)
		.toArray();
	return new Map(marks.map((mark) => [mark.announcementId, mark]));
}

/** Marks announcements read, or dismissed, for one merc only. */
export async function markAnnouncements(
	db: Db,
	owner: string,
	ids: readonly string[],
	how: "dismiss" | "read",
	now: Date
): Promise<void> {
	const marks = db.collection<StoredAnnouncementMark>(ANNOUNCEMENT_MARKS);
	const known = new Set(
		(
			await db
				.collection<StoredAnnouncement>(ANNOUNCEMENTS)
				.find({ _id: { $in: [...ids] } })
				.limit(ids.length)
				.toArray()
		).map((doc) => doc._id)
	);
	for (const announcementId of ids) {
		if (!known.has(announcementId)) {
			continue;
		}
		const _id = `${owner}:${announcementId}`;
		await upsertOnce(() =>
			marks.updateOne(
				{ _id },
				{
					$set: { keepUntil: new Date(now.getTime() + MARK_KEEP_MS) },
					$setOnInsert: {
						announcementId,
						dismissedAt: null,
						owner,
						readAt: null,
					},
				},
				{ upsert: true }
			)
		);
		await marks.updateOne({ _id, readAt: null }, { $set: { readAt: now } });
		if (how === "dismiss") {
			await marks.updateOne(
				{ _id, dismissedAt: null },
				{ $set: { dismissedAt: now } }
			);
		}
	}
}

let gameCache: { at: number; list: Announcement[] } | null = null;
/** The game server list is read again after this long. */
const GAME_CACHE_MS = 15_000;

/**
 * The live announcements for game servers, kept for a few seconds: every
 * game server asks with its heartbeat.
 */
export async function readGameAnnouncements(
	db: Db,
	now: Date
): Promise<Announcement[]> {
	const at = now.getTime();
	if (gameCache && isFresh(gameCache.at, at, GAME_CACHE_MS)) {
		return gameCache.list;
	}
	const list = await readLiveAnnouncements(db, now, "game");
	gameCache = { at, list };
	return list;
}

/** Forgets the game server list, after an admin changed announcements. */
export function forgetGameAnnouncements(): void {
	gameCache = null;
}

/** Indexes for announcements, created in the background at start. */
export const ensureAnnouncementIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run(async (db) => {
			await db
				.collection(ANNOUNCEMENTS)
				.createIndex({ startsAt: 1, liveUntil: 1 });
			await db.collection(ANNOUNCEMENTS).createIndex({ createdAt: -1 });
			const marks = db.collection(ANNOUNCEMENT_MARKS);
			await marks.createIndex({ owner: 1, announcementId: 1 });
			return marks.createIndex({ keepUntil: 1 }, { expireAfterSeconds: 0 });
		})
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the announcement indexes")
			),
			Effect.orElseSucceed(() => "")
		);
});
