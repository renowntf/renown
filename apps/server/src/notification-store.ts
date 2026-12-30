import { createHash } from "node:crypto";
import {
	defaultNotificationActions,
	NOTIFICATION_BODY_MAX,
	NOTIFICATION_KEEP_DAYS,
	NOTIFICATION_KINDS,
	NOTIFICATION_LIST_MAX,
	NOTIFICATION_STORE_MAX,
	NOTIFICATION_TITLE_MAX,
	type NotificationAction,
	type NotificationKind,
	notificationKindInfo,
	type RenownNotification,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { insertOnce } from "./lib/mongo-once";
import { pushSoon } from "./push/push-send";
import { createPushIndexes } from "./push/push-store";
import { Database } from "./services/database";

// Player notifications: one document per notification of one merc, made by
// `notify` when something happens to them (a party invite, a coin struck).
// The kinds, the answer's shape and the limits are in `@renown/game-data`
// (notifications.ts).
//
// `renown_notifications` is keyed by a hash of the merc and the event's
// dedupe key, so the same event never notifies twice (a sync retried, a coin
// struck twice). MongoDB removes a notification at `keepUntil`, 30 days on;
// past `NOTIFICATION_STORE_MAX` a merc's oldest go first. A dismissed one is
// kept until then, so its event cannot notify again.

export const NOTIFICATIONS = "renown_notifications";

const DAY_MS = 86_400_000;
const KEEP_MS = NOTIFICATION_KEEP_DAYS * DAY_MS;
const DEDUPE_KEY_MAX = 200;
const ICON_MAX = 200;
const DATA_KEYS_MAX = 12;
const DATA_VALUE_MAX = 200;
const ACTIONS_MAX = 3;

export interface StoredNotification {
	_id: string;
	actions: NotificationAction[];
	body: string;
	createdAt: Date;
	data: Record<string, string>;
	dedupeKey: string | null;
	dismissedAt: Date | null;
	expiresAt: Date | null;
	icon: string | null;
	/** MongoDB removes it after this. */
	keepUntil: Date;
	kind: NotificationKind;
	link: string | null;
	readAt: Date | null;
	steamId: string;
	title: string;
	/** The earlier of `expiresAt` and `keepUntil`: listed until then. */
	visibleUntil: Date;
}

/** What a feature hands `notify`. Only `kind` and `body` are needed. */
export interface NotifyInput {
	actions?: readonly NotificationAction[];
	body: string;
	data?: Readonly<Record<string, string | number>>;
	/** The same key for the same merc never notifies twice. */
	dedupeKey?: string;
	/** After this the card is not shown (an invite nobody answered). */
	expiresAt?: Date | string | null;
	/** A site asset path, or null for the kind's own picture. */
	icon?: string | null;
	kind: NotificationKind;
	/** A site path (`/locker`) or an https link. */
	link?: string | null;
	/**
	 * What a browser notification says instead of `body`. Needed when the body
	 * holds someone's words (a chat line, a staff answer): those are read on
	 * the site only, never on a lock screen.
	 */
	pushBody?: string;
	/** The card's heading; the kind's own when left out. */
	title?: string;
}

const STEAM_ID = /^[0-9]{17}$/;

function clip(value: string, max: number): string {
	return value.trim().slice(0, max);
}

function safeLink(link: string | null | undefined): string | null {
	return link && /^(\/|https:\/\/)/.test(link) && link.length <= 500
		? link
		: null;
}

function cleanData(
	data: Readonly<Record<string, string | number>> | undefined
): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [key, value] of Object.entries(data ?? {}).slice(
		0,
		DATA_KEYS_MAX
	)) {
		if (/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(key)) {
			out[key] = String(value).slice(0, DATA_VALUE_MAX);
		}
	}
	return out;
}

function dateOf(value: Date | string | null | undefined): Date | null {
	if (value === null || value === undefined) {
		return null;
	}
	const date = value instanceof Date ? value : new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

/** The id of a merc's notification for one event. */
export function notificationId(steamId: string, dedupeKey: string): string {
	return `n_${createHash("sha256")
		.update(`${steamId}\n${dedupeKey}`)
		.digest("base64url")
		.slice(0, 24)}`;
}

/** Drops a merc's oldest notifications past the most kept. */
async function prune(db: Db, steamId: string): Promise<void> {
	const collection = db.collection<StoredNotification>(NOTIFICATIONS);
	const count = await collection.countDocuments({ steamId });
	if (count <= NOTIFICATION_STORE_MAX) {
		return;
	}
	const oldest = await collection
		.find({ steamId })
		.sort({ createdAt: 1 })
		.limit(count - NOTIFICATION_STORE_MAX)
		.toArray();
	for (const doc of oldest) {
		await collection.deleteOne({ _id: doc._id });
	}
}

/**
 * Tells a merc something happened. Every feature calls this one. It never
 * throws: a notification that cannot be written is logged and skipped, and
 * the feature that called it goes on. True when a new one was written. The
 * merc's browsers are told after it (push/push-send.ts), without waiting.
 */
export async function notifyDb(
	db: Db,
	steamId: string,
	input: NotifyInput,
	now: Date = new Date()
): Promise<boolean> {
	try {
		if (!(STEAM_ID.test(steamId) && NOTIFICATION_KINDS.includes(input.kind))) {
			return false;
		}
		const expiresAt = dateOf(input.expiresAt);
		if (expiresAt && expiresAt.getTime() <= now.getTime()) {
			return false;
		}
		const dedupeKey = input.dedupeKey
			? input.dedupeKey.slice(0, DEDUPE_KEY_MAX)
			: null;
		const _id = notificationId(steamId, dedupeKey ?? crypto.randomUUID());
		const keepUntil = new Date(now.getTime() + KEEP_MS);
		const visibleUntil =
			expiresAt && expiresAt.getTime() < keepUntil.getTime()
				? expiresAt
				: keepUntil;
		const title =
			clip(input.title ?? "", NOTIFICATION_TITLE_MAX) ||
			notificationKindInfo(input.kind).heading;
		const actions = (input.actions ?? defaultNotificationActions(input.kind))
			.slice(0, ACTIONS_MAX)
			.map((action) => ({ id: action.id, label: clip(action.label, 24) }));
		const fields: Omit<StoredNotification, "_id"> = {
			actions,
			body: clip(input.body, NOTIFICATION_BODY_MAX),
			createdAt: now,
			data: cleanData(input.data),
			dedupeKey,
			dismissedAt: null,
			expiresAt,
			icon: input.icon ? input.icon.slice(0, ICON_MAX) : null,
			keepUntil,
			kind: input.kind,
			link: safeLink(input.link),
			readAt: null,
			steamId,
			title,
			visibleUntil,
		};
		const collection = db.collection<StoredNotification>(NOTIFICATIONS);
		const written = await insertOnce(collection, _id, fields);
		if (!written) {
			return false;
		}
		pushSoon(db, { _id, ...fields }, input.pushBody);
		await prune(db, steamId);
		return true;
	} catch (error) {
		console.warn(`Renown could not notify a merc (${input.kind})`, error);
		return false;
	}
}

/** `notifyDb` as an Effect for handlers: it never fails. */
export function notify(
	steamId: string,
	input: NotifyInput,
	now?: Date
): Effect.Effect<boolean, never, Database> {
	return Effect.gen(function* () {
		const database = yield* Database;
		return yield* database.run((db) => notifyDb(db, steamId, input, now));
	}).pipe(Effect.catchCause(() => Effect.succeed(false)));
}

export function publicNotification(
	doc: StoredNotification
): RenownNotification {
	return {
		actions: doc.actions ?? [],
		body: doc.body,
		createdAt: doc.createdAt.toISOString(),
		data: doc.data ?? {},
		expiresAt: doc.expiresAt ? doc.expiresAt.toISOString() : null,
		icon: doc.icon ?? null,
		id: doc._id,
		kind: doc.kind,
		link: doc.link ?? null,
		readAt: doc.readAt ? doc.readAt.toISOString() : null,
		title: doc.title,
	};
}

/** A merc's notifications still shown, newest first. */
export async function readNotifications(
	db: Db,
	steamId: string,
	now: Date,
	since: Date | null = null
): Promise<RenownNotification[]> {
	const docs = await db
		.collection<StoredNotification>(NOTIFICATIONS)
		.find({
			dismissedAt: null,
			steamId,
			visibleUntil: { $gt: now },
			...(since ? { createdAt: { $gt: since } } : {}),
		})
		.sort({ createdAt: -1 })
		.limit(NOTIFICATION_LIST_MAX)
		.toArray();
	return docs.map(publicNotification);
}

/** How many of a merc's notifications still shown are not read. */
export function countUnreadNotifications(
	db: Db,
	steamId: string,
	now: Date
): Promise<number> {
	return db.collection<StoredNotification>(NOTIFICATIONS).countDocuments({
		dismissedAt: null,
		readAt: null,
		steamId,
		visibleUntil: { $gt: now },
	});
}

/** Marks a merc's own notifications read: the ids given, or all of them. */
export async function markNotificationsRead(
	db: Db,
	steamId: string,
	target: { all: true } | { ids: readonly string[] },
	now: Date
): Promise<void> {
	const collection = db.collection<StoredNotification>(NOTIFICATIONS);
	const ids =
		"all" in target
			? (
					await collection
						.find({ readAt: null, steamId })
						.limit(NOTIFICATION_STORE_MAX)
						.toArray()
				).map((doc) => doc._id)
			: target.ids;
	for (const _id of ids) {
		// The merc's Steam ID in the filter: nobody touches another's.
		await collection.updateOne(
			{ _id, readAt: null, steamId },
			{ $set: { readAt: now } }
		);
	}
}

/** Takes a merc's own notifications off their list. */
export async function dismissNotifications(
	db: Db,
	steamId: string,
	ids: readonly string[],
	now: Date
): Promise<void> {
	await markNotificationsRead(db, steamId, { ids }, now);
	const collection = db.collection<StoredNotification>(NOTIFICATIONS);
	for (const _id of ids) {
		await collection.updateOne(
			{ _id, dismissedAt: null, steamId },
			{ $set: { dismissedAt: now } }
		);
	}
}

/**
 * Closes the notifications an answer made moot, such as a party invite the
 * merc took or turned down: read, and no longer shown. With no data key,
 * every open one of the kind goes. Never throws.
 */
export async function closeNotifications(
	db: Db,
	steamId: string,
	filter: { dataKey?: string; dataValue?: string; kind: NotificationKind },
	now: Date
): Promise<void> {
	try {
		const collection = db.collection<StoredNotification>(NOTIFICATIONS);
		const open = await collection
			.find({
				...(filter.dataKey
					? { [`data.${filter.dataKey}`]: filter.dataValue }
					: {}),
				kind: filter.kind,
				steamId,
				visibleUntil: { $gt: now },
			})
			.limit(20)
			.toArray();
		for (const doc of open) {
			await collection.updateOne(
				{ _id: doc._id, steamId },
				{
					$set: {
						expiresAt: now,
						readAt: doc.readAt ?? now,
						visibleUntil: now,
					},
				}
			);
		}
	} catch (error) {
		console.warn("Renown could not close a merc's notifications", error);
	}
}

/**
 * Deletes the notification of one event, for an event that was taken back,
 * such as a chat line staff removed. Never throws.
 */
export async function withdrawNotification(
	db: Db,
	steamId: string,
	dedupeKey: string
): Promise<void> {
	try {
		await db.collection<StoredNotification>(NOTIFICATIONS).deleteOne({
			_id: notificationId(steamId, dedupeKey.slice(0, DEDUPE_KEY_MAX)),
		});
	} catch (error) {
		console.warn("Renown could not withdraw a merc's notification", error);
	}
}

/** Indexes for notifications, created in the background at start. */
export const ensureNotificationIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run(async (db) => {
			const collection = db.collection(NOTIFICATIONS);
			await createPushIndexes(db);
			await collection.createIndex({ steamId: 1, createdAt: -1 });
			await collection.createIndex({ steamId: 1, readAt: 1, visibleUntil: 1 });
			return collection.createIndex(
				{ keepUntil: 1 },
				{ expireAfterSeconds: 0 }
			);
		})
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the notification indexes")
			),
			Effect.orElseSucceed(() => "")
		);
});
