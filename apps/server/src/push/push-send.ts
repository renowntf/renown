import {
	ANNOUNCEMENT_ID_PREFIX,
	type Announcement,
	isPushCategory,
	notificationKindInfo,
	type PushCategory,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import {
	claimAnnouncementPush,
	readLiveAnnouncements,
} from "../announcement-store";
import type { StoredNotification } from "../notification-store";
import { Database } from "../services/database";
import { type WebPushConfig, webPushConfig } from "./config";
import {
	dropPushSubscription,
	readLiveSessions,
	readMercSubscriptions,
	readPushSettingsOf,
	readSubscriptionsAfter,
	type StoredPushSubscription,
} from "./push-store";
import {
	type PushDelivery,
	type PushPayload,
	type PushSender,
	sendWebPush,
} from "./web-push";

// Sends the bell's notifications to the merc's browsers. `notifyDb` hands
// each one over the moment it is written and does not wait: nothing here can
// fail or slow the request that made it. Announcements are read by every
// merc and made by none, so a round of their own finds the ones that started.

/** Kept for a browser that is off, when the notification does not expire. */
const TTL_SECONDS = 24 * 60 * 60;
const BODY_MAX = 300;
/** How many browsers an announcement goes to at a time. */
const BATCH = 100;
/** An announcement older than this is not news: push was just turned on. */
const ANNOUNCEMENT_FRESH_MS = 60 * 60_000;
const ROUND_EVERY = "30 seconds";

/** Changed by the tests only. */
export const pushTuning: { send: PushSender } = { send: sendWebPush };

interface PushNotice {
	category: PushCategory;
	delivery: PushDelivery;
	payload: PushPayload;
}

/** A page of the site; a link to elsewhere opens the lobby, which shows it. */
function sitePath(link: string | null): string {
	return link?.startsWith("/") && !link.startsWith("//") ? link : "/";
}

function ttlUntil(expiresAt: Date | null, from: Date): number {
	if (!expiresAt) {
		return TTL_SECONDS;
	}
	const left = Math.ceil((expiresAt.getTime() - from.getTime()) / 1000);
	return Math.min(TTL_SECONDS, Math.max(1, left));
}

/**
 * One notification as its browser message, or null for a kind that is never
 * sent. `pushBody` stands in for a body only the merc should read.
 */
export function noticeOf(
	doc: StoredNotification,
	pushBody?: string
): PushNotice | null {
	const { category, sticky } = notificationKindInfo(doc.kind);
	if (!isPushCategory(category)) {
		return null;
	}
	return {
		category,
		delivery: {
			ttlSeconds: ttlUntil(doc.expiresAt, doc.createdAt),
			// What waits for an answer (a held match, an invite) runs out.
			urgency: sticky ? "high" : "normal",
		},
		payload: {
			at: doc.createdAt.toISOString(),
			body: (pushBody ?? doc.body).slice(0, BODY_MAX),
			tag: doc._id,
			title: doc.title,
			url: sitePath(doc.link),
		},
	};
}

export function announcementNotice(announcement: Announcement): PushNotice {
	return {
		category: "announcements",
		delivery: { ttlSeconds: TTL_SECONDS, urgency: "normal" },
		payload: {
			at: announcement.startsAt,
			body: announcement.body.slice(0, BODY_MAX),
			tag: `${ANNOUNCEMENT_ID_PREFIX}${announcement.id}`,
			title: announcement.title,
			url: sitePath(announcement.link),
		},
	};
}

/**
 * Sends one notice to these browsers: only where its switch is on, and only
 * while the session the browser signed in with still exists.
 */
async function deliver(
	db: Db,
	config: WebPushConfig,
	browsers: readonly StoredPushSubscription[],
	notice: PushNotice
): Promise<void> {
	const [settings, sessions] = await Promise.all([
		readPushSettingsOf(db, [
			...new Set(browsers.map((browser) => browser.userId)),
		]),
		readLiveSessions(
			db,
			browsers.flatMap((browser) => browser.sessionId ?? [])
		),
	]);
	await Promise.all(
		browsers.map(async (browser) => {
			if (browser.sessionId && !sessions.has(browser.sessionId)) {
				await dropPushSubscription(db, browser._id);
				return;
			}
			if (!settings.get(browser.userId)?.[notice.category]) {
				return;
			}
			const result = await pushTuning.send(
				{
					auth: browser.auth,
					endpoint: browser.endpoint,
					p256dh: browser.p256dh,
				},
				notice.payload,
				notice.delivery,
				config
			);
			if (result === "gone") {
				await dropPushSubscription(db, browser._id);
			}
		})
	);
}

async function pushNotification(
	db: Db,
	doc: StoredNotification,
	pushBody?: string
): Promise<void> {
	const config = webPushConfig();
	const notice = config ? noticeOf(doc, pushBody) : null;
	if (!(config && notice)) {
		return;
	}
	const browsers = await readMercSubscriptions(db, doc.steamId);
	if (browsers.length > 0) {
		await deliver(db, config, browsers, notice);
	}
}

/** Sends a notification just written. Returns at once and never throws. */
export function pushSoon(
	db: Db,
	doc: StoredNotification,
	pushBody?: string
): void {
	pushNotification(db, doc, pushBody).catch((error: unknown) => {
		console.warn("Renown could not send a browser notification", error);
	});
}

/** Sends every announcement that just started on the site, once. */
export async function pushAnnouncements(db: Db, now: Date): Promise<void> {
	const config = webPushConfig();
	if (!config) {
		return;
	}
	const since = now.getTime() - ANNOUNCEMENT_FRESH_MS;
	for (const announcement of await readLiveAnnouncements(db, now, "site")) {
		if (
			Date.parse(announcement.startsAt) < since ||
			!(await claimAnnouncementPush(db, announcement.id, now))
		) {
			continue;
		}
		const notice = announcementNotice(announcement);
		let after = "";
		let browsers: StoredPushSubscription[];
		do {
			browsers = await readSubscriptionsAfter(db, after, BATCH);
			await deliver(db, config, browsers, notice);
			after = browsers.at(-1)?._id ?? after;
		} while (browsers.length === BATCH);
	}
}

/** Looks for announcements that started, forked at start. */
export const announcementPushRounds = Effect.forever(
	Database.use((database) =>
		database.run((db) => pushAnnouncements(db, new Date()))
	).pipe(
		Effect.catchCause((cause) =>
			Effect.logWarning("The announcement push round failed", cause)
		),
		Effect.andThen(Effect.sleep(ROUND_EVERY))
	)
);
