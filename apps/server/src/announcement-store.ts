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
import { insertOnce, upsertOnce } from "./lib/mongo-once";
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
//
// A post carries the key of its draft, which becomes the id: a post sent again
// after a lost answer writes nothing new. A change names the version it was
// made from, so it never undoes what another admin did in between.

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

/** An announcement as the admin page gets it: a change names `updatedAt`. */
export interface AdminAnnouncement extends Announcement {
	updatedAt: string;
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

function adminAnnouncement(doc: StoredAnnouncement): AdminAnnouncement {
	return {
		...publicAnnouncement(doc),
		updatedAt: doc.updatedAt.toISOString(),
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
export async function readAllAnnouncements(
	db: Db
): Promise<AdminAnnouncement[]> {
	const docs = await db
		.collection<StoredAnnouncement>(ANNOUNCEMENTS)
		.find({})
		.sort({ createdAt: -1 })
		.limit(ADMIN_LIST_MAX)
		.toArray();
	return docs.map(adminAnnouncement);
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

/** The answer to a draft that is posted already. Null when it is not. */
async function postedBefore(
	db: Db,
	key: string,
	draft: AnnouncementDraft
): Promise<AnnouncementRefusal | { announcement: AdminAnnouncement } | null> {
	const doc = await db
		.collection<StoredAnnouncement>(ANNOUNCEMENTS)
		.findOne({ _id: key });
	if (!doc) {
		return null;
	}
	const sent = storedFields(draft, doc.startsAt);
	const same =
		sent.audience === doc.audience &&
		sent.body === doc.body &&
		sent.link === doc.link &&
		sent.liveUntil.getTime() === doc.liveUntil.getTime() &&
		sent.severity === doc.severity &&
		sent.startsAt.getTime() === doc.startsAt.getTime() &&
		sent.title === doc.title;
	return same
		? { announcement: adminAnnouncement(doc) }
		: {
				error:
					"This announcement is posted already, and it is not the same as yours. Nothing was saved. Look at the list, then save your change.",
				status: 409,
			};
}

/**
 * Writes a new announcement, or says why not. `key` names the draft: sent
 * again, it answers what the first try wrote. A refused draft leaves nothing
 * under its key.
 */
export async function createAnnouncement(
	db: Db,
	draft: AnnouncementDraft,
	createdBy: string,
	now: Date,
	key: string = crypto.randomUUID()
): Promise<AnnouncementRefusal | { announcement: AdminAnnouncement }> {
	const before = await postedBefore(db, key, draft);
	if (before) {
		return before;
	}
	const refusal = await draftRefusal(db, draft, now, key);
	if (refusal) {
		return refusal;
	}
	const fields = {
		...storedFields(draft, now),
		createdAt: now,
		createdBy,
		pushedAt: null,
		updatedAt: now,
	};
	const written = await insertOnce(
		db.collection<StoredAnnouncement>(ANNOUNCEMENTS),
		key,
		fields
	);
	// The same post, sent twice at once: the other one wrote it.
	const other = written ? null : await postedBefore(db, key, draft);
	return other ?? { announcement: adminAnnouncement({ _id: key, ...fields }) };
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

/** Why a change made from an older version is not saved. */
function changedSince(doc: StoredAnnouncement | null): AnnouncementRefusal {
	const takenDown = doc?.endsAt?.getTime() === doc?.updatedAt.getTime();
	return {
		error: takenDown
			? "Somebody took this announcement down after you opened it. Nothing was saved."
			: "Somebody changed this announcement after you opened it. Nothing was saved. Look at it as it is now, then make your change.",
		status: 409,
	};
}

/**
 * Changes the fields given of an announcement, or says why not. `seen` is the
 * `updatedAt` of the version the change was made from.
 */
export async function updateAnnouncement(
	db: Db,
	id: string,
	changes: Partial<AnnouncementDraft>,
	seen: string | undefined,
	now: Date
): Promise<AnnouncementRefusal | { announcement: AdminAnnouncement }> {
	const collection = db.collection<StoredAnnouncement>(ANNOUNCEMENTS);
	const current = await collection.findOne({ _id: id });
	if (!current) {
		return { error: "No announcement has this id", status: 404 };
	}
	if (seen === undefined) {
		return {
			error: "This page is out of date. Load it again, then make your change.",
			status: 409,
		};
	}
	if (seen !== current.updatedAt.toISOString()) {
		return changedSince(current);
	}
	const draft: AnnouncementDraft = { ...draftOf(current), ...changes };
	const refusal = await draftRefusal(db, draft, now, id);
	if (refusal) {
		return refusal;
	}
	const fields = storedFields(draft, now);
	const saved = await collection.updateOne(
		{ _id: id, updatedAt: current.updatedAt },
		{ $set: { ...fields, updatedAt: now } }
	);
	if (saved.matchedCount === 0) {
		return changedSince(await collection.findOne({ _id: id }));
	}
	return {
		announcement: adminAnnouncement({ ...current, ...fields, updatedAt: now }),
	};
}

/** Takes an announcement down: it ends now, and the record stays. */
export async function takeDownAnnouncement(
	db: Db,
	id: string,
	now: Date
): Promise<AnnouncementRefusal | { announcement: AdminAnnouncement }> {
	const collection = db.collection<StoredAnnouncement>(ANNOUNCEMENTS);
	const current = await collection.findOne({ _id: id });
	if (!current) {
		return { error: "No announcement has this id", status: 404 };
	}
	if (current.liveUntil.getTime() <= now.getTime()) {
		return { announcement: adminAnnouncement(current) };
	}
	const fields = { endsAt: now, liveUntil: now, updatedAt: now };
	await collection.updateOne({ _id: id }, { $set: fields });
	return { announcement: adminAnnouncement({ ...current, ...fields }) };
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
