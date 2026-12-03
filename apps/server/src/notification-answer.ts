import {
	ANNOUNCEMENT_ID_PREFIX,
	announcementNotification,
	NOTIFICATION_LIST_MAX,
	type NotificationsAnswer,
	type RenownNotification,
	sortNotifications,
} from "@renown/game-data";
import type { Db } from "mongodb";

import {
	markAnnouncements,
	readAnnouncementMarks,
	readLiveAnnouncements,
} from "./announcement-store";
import {
	countUnreadNotifications,
	dismissNotifications,
	markNotificationsRead,
	readNotifications,
} from "./notification-store";

// The merc's bell: their own notifications and the live site announcements
// in one list (notifications.ts in `@renown/game-data` has the shape). An
// announcement is listed as `announcement:<id>`, so reading and dismissing
// work the same for both; its marks are the merc's own.

/** Who the marks belong to: the Steam ID, else the account. */
export function notificationOwner(
	steamId: string | undefined,
	userId: string
): string {
	return steamId ?? `user:${userId}`;
}

/** The live site announcements with this merc's marks, dismissed ones left out. */
async function siteAnnouncementsFor(db: Db, owner: string, now: Date) {
	const live = await readLiveAnnouncements(db, now, "site");
	const marks = await readAnnouncementMarks(
		db,
		owner,
		live.map((announcement) => announcement.id)
	);
	return live.flatMap((announcement) => {
		const mark = marks.get(announcement.id);
		return mark?.dismissedAt
			? []
			: [
					{
						announcement,
						readAt: mark?.readAt ? mark.readAt.toISOString() : null,
					},
				];
	});
}

/** The whole answer of GET /api/renown/notifications. */
export async function readNotificationsAnswer(
	db: Db,
	merc: { owner: string; steamId: string | undefined },
	now: Date,
	since: Date | null = null
): Promise<NotificationsAnswer> {
	const [own, ownUnread, site] = await Promise.all([
		merc.steamId ? readNotifications(db, merc.steamId, now, since) : [],
		merc.steamId ? countUnreadNotifications(db, merc.steamId, now) : 0,
		siteAnnouncementsFor(db, merc.owner, now),
	]);
	const listed: RenownNotification[] = [
		...own,
		...site
			.filter(
				({ announcement }) =>
					!since || Date.parse(announcement.startsAt) > since.getTime()
			)
			.map(({ announcement, readAt }) =>
				announcementNotification(announcement, readAt)
			),
	];
	return {
		announcements: site.map(({ announcement }) => announcement),
		items: sortNotifications(listed).slice(0, NOTIFICATION_LIST_MAX),
		serverTime: now.toISOString(),
		unread: ownUnread + site.filter(({ readAt }) => !readAt).length,
	};
}

/** Unread across the merc's notifications and the live site announcements. */
export async function readUnreadTotal(
	db: Db,
	steamId: string,
	now: Date
): Promise<number> {
	const [own, site] = await Promise.all([
		countUnreadNotifications(db, steamId, now),
		siteAnnouncementsFor(db, steamId, now),
	]);
	return own + site.filter(({ readAt }) => !readAt).length;
}

/** Splits ids into the merc's own notifications and announcement ids. */
function splitIds(ids: readonly string[]): {
	announcements: string[];
	own: string[];
} {
	const announcements: string[] = [];
	const own: string[] = [];
	for (const id of new Set(ids)) {
		if (id.startsWith(ANNOUNCEMENT_ID_PREFIX)) {
			announcements.push(id.slice(ANNOUNCEMENT_ID_PREFIX.length));
		} else {
			own.push(id);
		}
	}
	return { announcements, own };
}

/** Marks read: the ids given, or everything on the merc's list. */
export async function markRead(
	db: Db,
	merc: { owner: string; steamId: string | undefined },
	target: { all: true } | { ids: readonly string[] },
	now: Date
): Promise<void> {
	if ("all" in target) {
		if (merc.steamId) {
			await markNotificationsRead(db, merc.steamId, target, now);
		}
		const site = await siteAnnouncementsFor(db, merc.owner, now);
		await markAnnouncements(
			db,
			merc.owner,
			site
				.filter(({ readAt }) => !readAt)
				.map(({ announcement }) => announcement.id),
			"read",
			now
		);
		return;
	}
	const { announcements, own } = splitIds(target.ids);
	if (merc.steamId && own.length > 0) {
		await markNotificationsRead(db, merc.steamId, { ids: own }, now);
	}
	await markAnnouncements(db, merc.owner, announcements, "read", now);
}

/** Takes the ids given off the merc's list. */
export async function dismiss(
	db: Db,
	merc: { owner: string; steamId: string | undefined },
	ids: readonly string[],
	now: Date
): Promise<void> {
	const { announcements, own } = splitIds(ids);
	if (merc.steamId && own.length > 0) {
		await dismissNotifications(db, merc.steamId, own, now);
	}
	await markAnnouncements(db, merc.owner, announcements, "dismiss", now);
}
