// Notifications: the TF2 main-menu kind. A small card slides in at the bottom
// right ("You have a new trade offer", "New item acquired!"), the bell counts
// what you have not read, and the list keeps the last month.
//
// Two sources, one list:
//   - player notifications, made by the API for one merc when something
//     happens to them (a trade offer, a party invite, a coin struck);
//   - announcements, written by an admin for everyone, shown as a banner on
//     the site and as a HUD notice and chat line on the game servers.
//
// The API answers GET /api/renown/notifications with `NotificationsAnswer`.
// An announcement is listed there too, as a notification whose id is
// `announcement:<id>`, so reading and dismissing work the same for both.
//
// This file imports only lib/ helpers, so the API, the plugin's sync and the
// site keep the same copy. Nothing here is sold, and nothing changes combat.

import { isRecord } from "./lib/numbers";

/** How long a player notification is kept, read or not. */
export const NOTIFICATION_KEEP_DAYS = 30;
/** The most notifications one answer lists, newest first. */
export const NOTIFICATION_LIST_MAX = 50;
/** The most a merc keeps; the oldest go first past this. */
export const NOTIFICATION_STORE_MAX = 200;
export const NOTIFICATION_TITLE_MAX = 80;
export const NOTIFICATION_BODY_MAX = 280;
export const ANNOUNCEMENT_BODY_MAX = 600;
/** Announcements live at once: more crowd the banner. */
export const ANNOUNCEMENT_LIVE_MAX = 5;
/** Prefix of an announcement's id in the notification list. */
export const ANNOUNCEMENT_ID_PREFIX = "announcement:";

/** Groups for the list's filter chips and for muting on the site. */
export type NotificationCategory =
	| "trades"
	| "party"
	| "items"
	| "progress"
	| "community"
	| "announcements";

export const NOTIFICATION_CATEGORIES: readonly {
	id: NotificationCategory;
	label: string;
}[] = [
	{ id: "trades", label: "Trades" },
	{ id: "party", label: "Party" },
	{ id: "items", label: "Items" },
	{ id: "progress", label: "Progress" },
	{ id: "community", label: "Community" },
	{ id: "announcements", label: "Announcements" },
];

export const NOTIFICATION_KINDS = [
	"trade_offer",
	"trade_accepted",
	"trade_declined",
	"trade_countered",
	"trade_invite",
	"party_invite",
	"party_joined",
	"party_left",
	"party_leader",
	"party_removed",
	"queue_left",
	"queue_ready",
	"item_received",
	"achievement",
	"badge",
	"honor",
	"contract_complete",
	"level_up",
	"recruit_joined",
	"community_goal",
	"surge_starting",
	"chat_mention",
	"announcement",
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** What a card's buttons do. The site maps each to its own call. */
export type NotificationActionId = "accept" | "decline" | "view" | "dismiss";

export interface NotificationAction {
	id: NotificationActionId;
	label: string;
}

export interface NotificationKindInfo {
	category: NotificationCategory;
	/** The card's heading when the notification has no title of its own. */
	heading: string;
	/** Answered with buttons (accept, decline) rather than just read. */
	actionable: boolean;
	/** Sound the site plays when the card slides in (a sound.ts name). */
	sound: "notify" | "item" | "achievement" | "alert";
	/** Kept on screen until answered instead of sliding away. */
	sticky: boolean;
}

// biome-ignore format: a table, one notification kind per row
const KIND_INFO: Record<NotificationKind, NotificationKindInfo> = {
	achievement: { actionable: false, category: "progress", heading: "Achievement unlocked!", sound: "achievement", sticky: false },
	announcement: { actionable: false, category: "announcements", heading: "Announcement", sound: "alert", sticky: false },
	badge: { actionable: false, category: "items", heading: "New badge!", sound: "item", sticky: false },
	// Someone @mentioned the merc or replied to them in the global chat.
	chat_mention: { actionable: false, category: "community", heading: "Global chat", sound: "notify", sticky: false },
	community_goal: { actionable: false, category: "community", heading: "Community contract", sound: "notify", sticky: false },
	contract_complete: { actionable: false, category: "progress", heading: "Contract complete!", sound: "achievement", sticky: false },
	honor: { actionable: false, category: "progress", heading: "You hold an honour!", sound: "achievement", sticky: false },
	item_received: { actionable: false, category: "items", heading: "New item acquired!", sound: "item", sticky: false },
	level_up: { actionable: false, category: "progress", heading: "Level up!", sound: "achievement", sticky: false },
	party_invite: { actionable: true, category: "party", heading: "Party invite", sound: "notify", sticky: true },
	party_joined: { actionable: false, category: "party", heading: "Party", sound: "notify", sticky: false },
	party_left: { actionable: false, category: "party", heading: "Party", sound: "notify", sticky: false },
	party_leader: { actionable: false, category: "party", heading: "Party leader", sound: "notify", sticky: false },
	party_removed: { actionable: false, category: "party", heading: "Party", sound: "notify", sticky: false },
	// A party member left the queue, or joined a server from the game instead.
	queue_left: { actionable: false, category: "party", heading: "Queue", sound: "notify", sticky: false },
	queue_ready: { actionable: true, category: "party", heading: "Your match is ready!", sound: "alert", sticky: true },
	recruit_joined: { actionable: false, category: "community", heading: "A recruit enlisted!", sound: "notify", sticky: false },
	// Only for mercs who asked to be told (surge-store.ts), once per event.
	surge_starting: { actionable: false, category: "community", heading: "Surge incoming!", sound: "alert", sticky: false },
	trade_accepted: { actionable: false, category: "trades", heading: "Trade accepted", sound: "item", sticky: false },
	trade_countered: { actionable: true, category: "trades", heading: "Counter offer", sound: "notify", sticky: false },
	trade_declined: { actionable: false, category: "trades", heading: "Trade declined", sound: "notify", sticky: false },
	trade_invite: { actionable: true, category: "trades", heading: "Trade request", sound: "notify", sticky: true },
	trade_offer: { actionable: true, category: "trades", heading: "You have a new trade offer", sound: "notify", sticky: false },
};

export function notificationKindInfo(
	kind: NotificationKind
): NotificationKindInfo {
	return KIND_INFO[kind];
}

export interface RenownNotification {
	id: string;
	kind: NotificationKind;
	title: string;
	body: string;
	/** A site path to open, such as `/locker` or `/trade?offer=12`. */
	link: string | null;
	/** A site asset path for the card's picture, or null for the kind's own. */
	icon: string | null;
	createdAt: string;
	readAt: string | null;
	/** After this the card is not shown (an invite nobody answered). */
	expiresAt: string | null;
	actions: readonly NotificationAction[];
	/** Ids the actions need: offerId, partyId, inviteId, matchId. */
	data: Readonly<Record<string, string>>;
}

export type AnnouncementSeverity = "info" | "event" | "warning" | "maintenance";
/** Where it shows: the site, the game servers, or both. */
export type AnnouncementAudience = "everyone" | "site" | "game";

export const ANNOUNCEMENT_SEVERITIES: readonly AnnouncementSeverity[] = [
	"info",
	"event",
	"warning",
	"maintenance",
];
export const ANNOUNCEMENT_AUDIENCES: readonly AnnouncementAudience[] = [
	"everyone",
	"site",
	"game",
];

export interface Announcement {
	id: string;
	title: string;
	body: string;
	link: string | null;
	severity: AnnouncementSeverity;
	audience: AnnouncementAudience;
	startsAt: string;
	/** Null: until an admin takes it down. */
	endsAt: string | null;
	createdAt: string;
	/** The admin's name as shown, never their Steam ID. */
	createdBy: string;
}

export interface NotificationsAnswer {
	items: readonly RenownNotification[];
	/** Unread across everything kept, not only the listed items. */
	unread: number;
	/** Live announcements for the site banner, newest first. */
	announcements: readonly Announcement[];
	serverTime: string;
}

/** What an admin sends to create or change an announcement. */
export interface AnnouncementDraft {
	title: string;
	body: string;
	link: string | null;
	severity: AnnouncementSeverity;
	audience: AnnouncementAudience;
	startsAt: string | null;
	endsAt: string | null;
}

export function announcementIsLive(
	announcement: Announcement,
	now: Date
): boolean {
	const start = Date.parse(announcement.startsAt);
	const end = announcement.endsAt
		? Date.parse(announcement.endsAt)
		: Number.POSITIVE_INFINITY;
	return start <= now.getTime() && now.getTime() < end;
}

export function announcementShowsOn(
	announcement: Announcement,
	place: "site" | "game"
): boolean {
	return (
		announcement.audience === "everyone" || announcement.audience === place
	);
}

/** An announcement as an entry of the notification list. */
export function announcementNotification(
	announcement: Announcement,
	readAt: string | null
): RenownNotification {
	return {
		actions: announcement.link ? [{ id: "view", label: "Read more" }] : [],
		body: announcement.body,
		createdAt: announcement.startsAt,
		data: { announcementId: announcement.id, severity: announcement.severity },
		expiresAt: announcement.endsAt,
		icon: null,
		id: `${ANNOUNCEMENT_ID_PREFIX}${announcement.id}`,
		kind: "announcement",
		link: announcement.link,
		readAt,
		title: announcement.title,
	};
}

/** The buttons a kind gets when its maker gives none. */
export function defaultNotificationActions(
	kind: NotificationKind
): NotificationAction[] {
	switch (kind) {
		case "party_invite":
		case "trade_invite":
			return [
				{ id: "accept", label: "Accept" },
				{ id: "decline", label: "Decline" },
			];
		case "trade_offer":
		case "trade_countered":
			return [{ id: "view", label: "View offer" }];
		case "queue_ready":
			return [{ id: "accept", label: "Join" }];
		default:
			return [];
	}
}

/** Checks an admin's draft. Returns the problem, or null when it is fine. */
export function announcementDraftProblem(
	draft: AnnouncementDraft
): string | null {
	if (!draft.title.trim()) return "A title is needed.";
	if (draft.title.length > NOTIFICATION_TITLE_MAX)
		return `Keep the title under ${NOTIFICATION_TITLE_MAX} characters.`;
	if (draft.body.length > ANNOUNCEMENT_BODY_MAX)
		return `Keep the text under ${ANNOUNCEMENT_BODY_MAX} characters.`;
	if (draft.link && !/^(\/|https:\/\/)/.test(draft.link))
		return "Links start with / or https://.";
	if (draft.startsAt && Number.isNaN(Date.parse(draft.startsAt)))
		return "The start time is not a date.";
	if (draft.endsAt && Number.isNaN(Date.parse(draft.endsAt)))
		return "The end time is not a date.";
	if (
		draft.startsAt &&
		draft.endsAt &&
		Date.parse(draft.endsAt) <= Date.parse(draft.startsAt)
	) {
		return "It must end after it starts.";
	}
	return null;
}

// Parsing what the API sends. Anything malformed is dropped, not guessed.

function text(value: unknown): string | null {
	return typeof value === "string" && value.length > 0 ? value : null;
}

function date(value: unknown): string | null {
	return typeof value === "string" && !Number.isNaN(Date.parse(value))
		? value
		: null;
}

function oneOf<T extends string>(
	values: readonly T[],
	value: unknown
): value is T {
	return (
		typeof value === "string" && (values as readonly string[]).includes(value)
	);
}

const ACTION_IDS: readonly NotificationActionId[] = [
	"accept",
	"decline",
	"view",
	"dismiss",
];

function parseActions(value: unknown): NotificationAction[] {
	if (!Array.isArray(value)) return [];
	return value.flatMap((entry) =>
		isRecord(entry) && oneOf(ACTION_IDS, entry.id) && text(entry.label)
			? [{ id: entry.id, label: String(entry.label).slice(0, 24) }]
			: []
	);
}

function parseData(value: unknown): Record<string, string> {
	if (!isRecord(value)) return {};
	const out: Record<string, string> = {};
	for (const [key, entry] of Object.entries(value)) {
		if (typeof entry === "string" || typeof entry === "number")
			out[key] = String(entry);
	}
	return out;
}

export function parseNotification(value: unknown): RenownNotification | null {
	if (!isRecord(value)) return null;
	const id = text(value.id);
	const createdAt = date(value.createdAt);
	if (!(id && createdAt && oneOf(NOTIFICATION_KINDS, value.kind))) return null;
	return {
		actions: parseActions(value.actions),
		body: (typeof value.body === "string" ? value.body : "").slice(
			0,
			ANNOUNCEMENT_BODY_MAX
		),
		createdAt,
		data: parseData(value.data),
		expiresAt: date(value.expiresAt),
		icon: text(value.icon),
		id,
		kind: value.kind,
		link: text(value.link),
		readAt: date(value.readAt),
		title: (text(value.title) ?? KIND_INFO[value.kind].heading).slice(
			0,
			NOTIFICATION_TITLE_MAX
		),
	};
}

export function parseAnnouncement(value: unknown): Announcement | null {
	if (!isRecord(value)) return null;
	const id = text(value.id);
	const title = text(value.title);
	const startsAt = date(value.startsAt);
	const createdAt = date(value.createdAt);
	if (!(id && title && startsAt && createdAt)) return null;
	return {
		audience: oneOf(ANNOUNCEMENT_AUDIENCES, value.audience)
			? value.audience
			: "everyone",
		body: (typeof value.body === "string" ? value.body : "").slice(
			0,
			ANNOUNCEMENT_BODY_MAX
		),
		createdAt,
		createdBy: text(value.createdBy) ?? "Admin",
		endsAt: date(value.endsAt),
		id,
		link: text(value.link),
		severity: oneOf(ANNOUNCEMENT_SEVERITIES, value.severity)
			? value.severity
			: "info",
		startsAt,
		title: title.slice(0, NOTIFICATION_TITLE_MAX),
	};
}

export function parseNotificationsAnswer(
	value: unknown
): NotificationsAnswer | null {
	if (!(isRecord(value) && Array.isArray(value.items))) return null;
	const items = value.items.flatMap((entry) => parseNotification(entry) ?? []);
	const announcements = Array.isArray(value.announcements)
		? value.announcements.flatMap((entry) => parseAnnouncement(entry) ?? [])
		: [];
	const unread =
		typeof value.unread === "number" && Number.isFinite(value.unread)
			? Math.max(0, Math.trunc(value.unread))
			: items.filter((item) => !item.readAt).length;
	return {
		announcements,
		items: items.slice(0, NOTIFICATION_LIST_MAX),
		serverTime: date(value.serverTime) ?? new Date().toISOString(),
		unread,
	};
}

/** Newest first; unread before read when made at the same moment. */
export function sortNotifications(
	items: readonly RenownNotification[]
): RenownNotification[] {
	return [...items].sort(
		(a, b) =>
			Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
			Number(Boolean(a.readAt)) - Number(Boolean(b.readAt))
	);
}

/** Cards still worth showing: not expired. */
export function visibleNotifications(
	items: readonly RenownNotification[],
	now: Date
): RenownNotification[] {
	return items.filter(
		(item) => !item.expiresAt || Date.parse(item.expiresAt) > now.getTime()
	);
}
