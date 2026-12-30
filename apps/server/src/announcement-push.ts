import type { Db } from "mongodb";

import {
	ANNOUNCEMENTS,
	type AnnouncementPush,
	type StoredAnnouncement,
} from "./announcement-store";

// Where the sending of an announcement to browsers is (push/push-send.ts): one
// sender at a time, and another one goes on where it stopped.

/** Sending to browsers that stopped is taken up again after this. */
const PUSH_LEASE_MS = 60_000;

/**
 * For the one caller that may send this announcement to browsers now: where
 * to go on. Null when it is done, when somebody else sends it, or when it
 * never began and `mayBegin` is false.
 */
export async function claimAnnouncementPush(
	db: Db,
	id: string,
	now: Date,
	mayBegin: boolean
): Promise<AnnouncementPush | null> {
	const collection = db.collection<StoredAnnouncement>(ANNOUNCEMENTS);
	const doc = await collection.findOne({ _id: id });
	if (doc?.pushedAt) {
		const { pushing } = doc;
		return pushing && pushing.leasedUntil <= now
			? await moveAnnouncementPush(db, id, pushing, pushing.after, now)
			: null;
	}
	if (!(doc && mayBegin)) {
		return null;
	}
	const pushing = {
		after: "",
		leasedUntil: new Date(now.getTime() + PUSH_LEASE_MS),
	};
	const begun = await collection.updateOne(
		{ _id: id, pushedAt: null },
		{ $set: { pushedAt: now, pushing } }
	);
	return begun.matchedCount === 1 ? pushing : null;
}

/** Matches the announcement only while `held` is still where sending is. */
function heldPush(id: string, held: AnnouncementPush) {
	return {
		_id: id,
		"pushing.after": held.after,
		"pushing.leasedUntil": held.leasedUntil,
	};
}

/**
 * Moves the sending on to `after` and keeps it for a while longer. Null when
 * somebody else took it over: the caller then sends nothing more.
 */
export async function moveAnnouncementPush(
	db: Db,
	id: string,
	held: AnnouncementPush,
	after: string,
	now: Date
): Promise<AnnouncementPush | null> {
	const pushing = {
		after,
		leasedUntil: new Date(now.getTime() + PUSH_LEASE_MS),
	};
	const moved = await db
		.collection<StoredAnnouncement>(ANNOUNCEMENTS)
		.updateOne(heldPush(id, held), { $set: { pushing } });
	return moved.matchedCount === 1 ? pushing : null;
}

/** Every browser was handed this announcement. */
export async function finishAnnouncementPush(
	db: Db,
	id: string,
	held: AnnouncementPush
): Promise<void> {
	await db
		.collection<StoredAnnouncement>(ANNOUNCEMENTS)
		.updateOne(heldPush(id, held), { $set: { pushing: null } });
}
