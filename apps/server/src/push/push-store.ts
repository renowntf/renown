import { createHash } from "node:crypto";
import { type PushSettings, pushSettingsOf } from "@renown/game-data";
import type { Db, ObjectId } from "mongodb";

import { upsertOnce } from "../lib/mongo-once";
import { storedUserIds } from "../steam-account";
import type { PushTarget } from "./web-push";

// The browsers that asked for notifications, and what each merc wants sent.
//
// `renown_push_subscriptions` holds one document per browser, keyed by a hash
// of its push address, so a browser belongs to one account at a time: the
// last one that turned it on. It names the session it was made in, and it is
// removed when that session ends (signed out here or everywhere, or run out),
// when the merc turns it off and when the push service says it is gone.
// `renown_push_settings` holds the switches, one document per account.

export const PUSH_SUBSCRIPTIONS = "renown_push_subscriptions";
export const PUSH_SETTINGS = "renown_push_settings";

/** The most browsers one account keeps; the one seen longest ago goes. */
export const PUSH_BROWSERS_MAX = 10;

export interface StoredPushSubscription extends PushTarget {
	_id: string;
	createdAt: Date;
	/** The Better Auth session it was made in. */
	sessionId: string | null;
	/** Null for an account without Steam: it hears announcements only. */
	steamId: string | null;
	updatedAt: Date;
	userId: string;
}

interface StoredPushSettings {
	_id: string;
	settings: PushSettings;
	updatedAt: Date;
}

export interface PushOwner {
	sessionId: string | null;
	steamId: string | null;
	userId: string;
}

function subscriptionId(endpoint: string): string {
	return createHash("sha256").update(endpoint).digest("base64url");
}

function subscriptions(db: Db) {
	return db.collection<StoredPushSubscription>(PUSH_SUBSCRIPTIONS);
}

/** Keeps a browser for an account, taking it from any other. */
export async function savePushSubscription(
	db: Db,
	owner: PushOwner,
	target: PushTarget,
	now: Date
): Promise<void> {
	await upsertOnce(() =>
		subscriptions(db).updateOne(
			{ _id: subscriptionId(target.endpoint) },
			{
				$set: { ...target, ...owner, updatedAt: now },
				$setOnInsert: { createdAt: now },
			},
			{ upsert: true }
		)
	);
	const kept = await subscriptions(db)
		.find({ userId: owner.userId })
		.sort({ updatedAt: -1 })
		.limit(PUSH_BROWSERS_MAX * 2)
		.toArray();
	for (const extra of kept.slice(PUSH_BROWSERS_MAX)) {
		await subscriptions(db).deleteOne({ _id: extra._id });
	}
}

/** Forgets a browser of this account; another account's stays. */
export async function removePushSubscription(
	db: Db,
	userId: string,
	endpoint: string
): Promise<void> {
	await subscriptions(db).deleteOne({
		_id: subscriptionId(endpoint),
		userId,
	});
}

export async function dropPushSubscription(db: Db, id: string): Promise<void> {
	await subscriptions(db).deleteOne({ _id: id });
}

export function readMercSubscriptions(
	db: Db,
	steamId: string
): Promise<StoredPushSubscription[]> {
	return subscriptions(db)
		.find({ steamId })
		.limit(PUSH_BROWSERS_MAX * 2)
		.toArray();
}

/** Every browser, a page at a time, in the order of their ids. */
export function readSubscriptionsAfter(
	db: Db,
	after: string,
	count: number
): Promise<StoredPushSubscription[]> {
	return subscriptions(db)
		.find({ _id: { $gt: after } })
		.sort({ _id: 1 })
		.limit(count)
		.toArray();
}

/**
 * The sessions of these that still sign someone in. One that ran out can stay
 * in the database: it goes only when its browser comes back.
 */
export async function readLiveSessions(
	db: Db,
	sessionIds: readonly string[],
	now: Date
): Promise<Set<string>> {
	if (sessionIds.length === 0) {
		return new Set();
	}
	const rows = await db
		.collection<{ _id: string | ObjectId; expiresAt: Date }>("session")
		.find({
			_id: { $in: sessionIds.flatMap(storedUserIds) },
			expiresAt: { $gt: now },
		})
		.limit(sessionIds.length)
		.toArray();
	return new Set(rows.map((row) => String(row._id)));
}

export async function readPushSettings(
	db: Db,
	userId: string
): Promise<PushSettings> {
	const stored = await db
		.collection<StoredPushSettings>(PUSH_SETTINGS)
		.findOne({ _id: userId });
	return pushSettingsOf(stored?.settings);
}

/** The switches of several accounts, by account. */
export async function readPushSettingsOf(
	db: Db,
	userIds: readonly string[]
): Promise<Map<string, PushSettings>> {
	const stored = await db
		.collection<StoredPushSettings>(PUSH_SETTINGS)
		.find({ _id: { $in: [...userIds] } })
		.limit(userIds.length)
		.toArray();
	const byId = new Map(stored.map((doc) => [doc._id, doc.settings]));
	return new Map(userIds.map((id) => [id, pushSettingsOf(byId.get(id))]));
}

/** Changes the switches given and leaves the others. */
export async function savePushSettings(
	db: Db,
	userId: string,
	changes: Partial<PushSettings>,
	now: Date
): Promise<void> {
	// Written switch by switch, so two changes at once both hold.
	const fields: Record<string, unknown> = Object.fromEntries(
		Object.entries(changes).map(([key, on]) => [`settings.${key}`, on])
	);
	await upsertOnce(() =>
		db
			.collection<StoredPushSettings>(PUSH_SETTINGS)
			.updateOne(
				{ _id: userId },
				{ $set: { ...fields, updatedAt: now } },
				{ upsert: true }
			)
	);
}

/**
 * The switches of two accounts that become one: what the staying account set
 * wins, what it never set comes from the other. Safe to repeat. The browsers
 * stay behind: each one is turned on by the merc who uses it.
 */
export async function joinPushSettings(
	db: Db,
	join: { fromUserId: string; intoUserId: string },
	now: Date
): Promise<void> {
	const stored = db.collection<StoredPushSettings>(PUSH_SETTINGS);
	const from = await stored.findOne({ _id: join.fromUserId });
	if (!from) {
		return;
	}
	const into = await stored.findOne({ _id: join.intoUserId });
	await stored.replaceOne(
		{ _id: join.intoUserId },
		{ settings: { ...from.settings, ...into?.settings }, updatedAt: now },
		{ upsert: true }
	);
	await stored.deleteOne({ _id: join.fromUserId });
}

/** Made with the notification indexes at start. */
export async function createPushIndexes(db: Db): Promise<void> {
	await db.collection(PUSH_SUBSCRIPTIONS).createIndex({ steamId: 1 });
	await db
		.collection(PUSH_SUBSCRIPTIONS)
		.createIndex({ userId: 1, updatedAt: -1 });
}
