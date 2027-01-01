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
	finishAnnouncementPush,
	moveAnnouncementPush,
} from "../announcement-push";
import {
	type AnnouncementPush,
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
// merc and made by none, so a round of their own finds the ones that started,
// and goes on with one that a restart or an outage stopped halfway.

/** Kept for a browser that is off, when the notification does not expire. */
const TTL_SECONDS = 24 * 60 * 60;
const BODY_MAX = 300;
/** How many browsers an announcement goes to at a time. */
const BATCH = 100;
/** An announcement older than this is not news: push was just turned on. */
const ANNOUNCEMENT_FRESH_MS = 60 * 60_000;
/** One that stopped halfway is not taken up again this long after its start. */
const ANNOUNCEMENT_RESUME_MS = 24 * 60 * 60_000;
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
 * The browsers of these that get a notice of this category: only where its
 * switch is on, and only while the session the browser signed in with still
 * stands. One whose session is gone or ran out is forgotten.
 */
async function browsersFor(
	db: Db,
	browsers: readonly StoredPushSubscription[],
	category: PushCategory
): Promise<StoredPushSubscription[]> {
	const [settings, sessions] = await Promise.all([
		readPushSettingsOf(db, [
			...new Set(browsers.map((browser) => browser.userId)),
		]),
		readLiveSessions(
			db,
			browsers.flatMap((browser) => browser.sessionId ?? []),
			new Date()
		),
	]);
	const isSignedOut = ({ sessionId }: StoredPushSubscription) =>
		Boolean(sessionId && !sessions.has(sessionId));
	await Promise.all(
		browsers
			.filter(isSignedOut)
			.map((browser) => dropPushSubscription(db, browser._id))
	);
	return browsers.filter(
		(browser) =>
			!isSignedOut(browser) && settings.get(browser.userId)?.[category]
	);
}

async function deliver(
	db: Db,
	config: WebPushConfig,
	browsers: readonly StoredPushSubscription[],
	notice: PushNotice
): Promise<void> {
	await Promise.all(
		browsers.map(async (browser) => {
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
		const ready = await browsersFor(db, browsers, notice.category);
		await deliver(db, config, ready, notice);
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

/** The batch on its way to the browsers now; done when nothing is sent. */
let batchSent: Promise<void> = Promise.resolve();
let isEnding = false;

/**
 * For the API's stop: no new batch begins, and the one on its way is done
 * once this resolves. The next API goes on after it.
 */
export async function endAnnouncementPushes(): Promise<void> {
	isEnding = true;
	await batchSent;
}

/** For the tests only: as before endAnnouncementPushes. */
export function allowAnnouncementPushes(): void {
	isEnding = false;
}

/**
 * Sends one announcement from where `claim` says. The place is saved before
 * each batch goes out: a stop in the middle of a batch leaves some of its
 * browsers without the notice, and gives it to none of them twice.
 */
async function pushAnnouncement(
	db: Db,
	config: WebPushConfig,
	announcement: Announcement,
	claim: AnnouncementPush
): Promise<void> {
	const { id } = announcement;
	const notice = announcementNotice(announcement);
	const sendBatch = async (
		from: AnnouncementPush,
		last: string,
		browsers: readonly StoredPushSubscription[]
	) => {
		const next = await moveAnnouncementPush(db, id, from, last, new Date());
		if (next) {
			await deliver(db, config, browsers, notice);
		}
		return next;
	};
	let held: AnnouncementPush | null = claim;
	while (held) {
		const browsers = await readSubscriptionsAfter(db, held.after, BATCH);
		const last = browsers.at(-1)?._id;
		if (last === undefined) {
			await finishAnnouncementPush(db, id, held);
			return;
		}
		const ready = await browsersFor(db, browsers, notice.category);
		if (isEnding) {
			return;
		}
		// Set before the place is saved, so a stop waits for both.
		const batch = sendBatch(held, last, ready);
		batchSent = batch.then(
			() => undefined,
			() => undefined
		);
		held = await batch;
	}
}

/** Sends every announcement that just started on the site, once. */
export async function pushAnnouncements(db: Db, now: Date): Promise<void> {
	const config = webPushConfig();
	if (!config) {
		return;
	}
	for (const announcement of await readLiveAnnouncements(db, now, "site")) {
		const age = now.getTime() - Date.parse(announcement.startsAt);
		if (age > ANNOUNCEMENT_RESUME_MS) {
			continue;
		}
		const claim = await claimAnnouncementPush(
			db,
			announcement.id,
			now,
			age <= ANNOUNCEMENT_FRESH_MS
		);
		if (claim) {
			await pushAnnouncement(db, config, announcement, claim);
		}
	}
}

/** Looks for announcements that started or stopped halfway, forked at start. */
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
