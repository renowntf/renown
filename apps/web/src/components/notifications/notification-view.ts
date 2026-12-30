// Notifications as the site shows them: which cards pop, what the bell
// counts, how the list filters, and how a notice the site makes itself (from
// the trade and party polls) gives way to the same notice from the API. No
// markup and no requests live here, so all of it can be tested on its own.

import type {
	NotificationAction,
	NotificationCategory,
	NotificationKind,
	NotificationsAnswer,
	RenownNotification,
} from "@renown/game-data";
import {
	defaultNotificationActions,
	notificationKindInfo,
	sortNotifications,
} from "@renown/game-data";

/** Ids of notices the site made itself start with this. */
export const LOCAL_ID_PREFIX = "local:";
/** A card that is not sticky slides away after this, unless hovered. */
export const CARD_SHOW_MS = 8000;
/** Only notices this new pop a card; older ones wait in the list. */
export const POP_FRESH_MS = 15 * 60_000;
/** How many ids the device remembers per list (popped, read, dismissed). */
export const REMEMBERED_MAX = 200;

export type NotificationFilter = NotificationCategory | "all";

/** What this device has done before the API knows: read and dismissed. */
export interface NotificationLedger {
	/** The API's notices made up to this time count as read ("Mark all read").
	 * It is the API's time: this device's clock may be fast. */
	allReadAt: number | null;
	dismissed: ReadonlySet<string>;
	read: ReadonlySet<string>;
}

export const EMPTY_LEDGER: NotificationLedger = {
	allReadAt: null,
	dismissed: new Set(),
	read: new Set(),
};

export function isLocalNotification(item: RenownNotification): boolean {
	return item.id.startsWith(LOCAL_ID_PREFIX);
}

/** The data keys that name the thing a notice is about. */
const EVENT_KEYS = [
	"offerId",
	"inviteId",
	"tradeId",
	"partyId",
	"matchId",
] as const;

/** Kinds that tell of the same event, so a local notice and the API's match. */
function family(kind: NotificationKind): string {
	if (kind === "trade_invite") {
		return "trade-live";
	}
	if (kind.startsWith("trade_")) {
		return "trade-offer";
	}
	if (kind === "party_invite") {
		return "party-invite";
	}
	return kind;
}

/** What makes two notices the same event: "trade-offer:offer-12". */
export function eventKeys(item: RenownNotification): string[] {
	const head = `${family(item.kind)}:`;
	// Comings and goings are about one merc in one party.
	if (
		item.kind === "party_joined" ||
		item.kind === "party_left" ||
		item.kind === "queue_left"
	) {
		return item.data.partyId
			? [`${head}${item.data.partyId}:${item.data.steamId ?? ""}`]
			: [];
	}
	const keys = EVENT_KEYS.flatMap((key) =>
		item.data[key] ? [`${head}${item.data[key]}`] : []
	);
	// A queue that is ready is one event at a time, whatever the API names it.
	return item.kind === "queue_ready" ? [...keys, "queue_ready"] : keys;
}

/**
 * The API's "match is ready" notices the live queue says are over. While the
 * site knows the queue (`queueSeen`), it makes its own notice for a ready
 * match; with none, the merc left the queue or the match, and the API's
 * notice would only send them to a slot that is gone.
 */
export function staleReady(
	server: readonly RenownNotification[],
	local: readonly RenownNotification[],
	queueSeen: boolean
): Set<string> {
	if (!queueSeen || local.some((item) => item.kind === "queue_ready")) {
		return new Set();
	}
	return new Set(
		server.filter((item) => item.kind === "queue_ready").map((item) => item.id)
	);
}

/**
 * The notices of invites to live trades that are over (`ended`, trade ids) and
 * not put away yet: the API's and the site's own copy, or one would follow
 * the other. Their card would cover the counter for as long as the invite
 * could have been answered, with a Decline that ends the trade.
 */
export function endedInviteNotices(
	items: readonly RenownNotification[],
	ended: readonly string[],
	ledger: NotificationLedger
): string[] {
	return items
		.filter(
			({ data, id, kind }) =>
				kind === "trade_invite" &&
				ended.includes(data.inviteId ?? data.tradeId ?? "") &&
				!ledger.dismissed.has(id)
		)
		.map((item) => item.id);
}

/**
 * The API's notices and the site's own, as one list, newest first. A local
 * notice the API also sent is dropped: the API's has the id that read and
 * dismiss calls know. Dismissed ones, and ready matches that are over
 * (`staleReady`), are left out.
 */
export function mergeNotifications(
	server: readonly RenownNotification[],
	local: readonly RenownNotification[],
	ledger: NotificationLedger = EMPTY_LEDGER,
	queueSeen = false
): RenownNotification[] {
	const stale = staleReady(server, local, queueSeen);
	const live = server.filter((item) => !stale.has(item.id));
	const known = new Set(live.flatMap(eventKeys));
	const fromSite = local.filter(
		(item) => !eventKeys(item).some((key) => known.has(key))
	);
	return sortNotifications(
		[...live, ...fromSite].filter((item) => !ledger.dismissed.has(item.id))
	);
}

/**
 * Cards whose notice gave way to another copy of the same event (the API's
 * copy of the site's own) carry on under the new id, where they were.
 */
export function carryCards(
	cards: readonly string[],
	known: readonly RenownNotification[],
	items: readonly RenownNotification[]
): string[] {
	const shown = new Set(items.map((item) => item.id));
	const byId = new Map(known.map((item) => [item.id, item]));
	const carried = cards.map((id) => {
		const gone = shown.has(id) ? undefined : byId.get(id);
		if (!gone) {
			return id;
		}
		const keys = new Set(eventKeys(gone));
		const twin = items.find((item) =>
			eventKeys(item).some((key) => keys.has(key))
		);
		return twin?.id ?? id;
	});
	return carried.filter((id, index) => carried.indexOf(id) === index);
}

/**
 * Local notices made again on the next poll keep the time they were first
 * seen, so a notice does not keep looking new (or pop again).
 */
export function keepFirstSeen(
	previous: readonly RenownNotification[],
	next: readonly RenownNotification[]
): RenownNotification[] {
	const seen = new Map(previous.map((item) => [item.id, item.createdAt]));
	return next.map((item) => {
		const first = seen.get(item.id);
		return first && first !== item.createdAt
			? { ...item, createdAt: first }
			: item;
	});
}

/**
 * True once a notice was read. The site's own carry this device's time, which
 * says nothing against `allReadAt`: those are read by their id.
 */
export function isRead(
	item: RenownNotification,
	ledger: NotificationLedger
): boolean {
	return (
		item.readAt !== null ||
		ledger.read.has(item.id) ||
		(ledger.allReadAt !== null &&
			!isLocalNotification(item) &&
			Date.parse(item.createdAt) <= ledger.allReadAt)
	);
}

/**
 * The marks after "Mark all read": the API's notices up to its last answer,
 * and every one of the site's own that is known now.
 */
export function markedAllRead(
	ledger: NotificationLedger,
	answer: Pick<NotificationsAnswer, "serverTime"> | null,
	known: readonly RenownNotification[]
): NotificationLedger {
	return {
		...ledger,
		allReadAt: answer ? Date.parse(answer.serverTime) : ledger.allReadAt,
		read: new Set([
			...ledger.read,
			...known.filter(isLocalNotification).map((item) => item.id),
		]),
	};
}

export function isExpired(item: RenownNotification, now: number): boolean {
	return item.expiresAt !== null && Date.parse(item.expiresAt) <= now;
}

/**
 * What the bell counts. The API counts every unread notice it keeps, not only
 * the ones it listed; what this device read since that answer comes off, as
 * do ready matches that are over, and the site's own unread notices go on.
 */
export function unreadCount(
	answer: Pick<NotificationsAnswer, "items" | "unread" | "serverTime"> | null,
	local: readonly RenownNotification[],
	ledger: NotificationLedger,
	queueSeen = false
): number {
	let server = 0;
	if (answer) {
		const stale = staleReady(answer.items, local, queueSeen);
		const answeredAt = Date.parse(answer.serverTime);
		if (ledger.allReadAt !== null && answeredAt <= ledger.allReadAt) {
			// Everything was marked read after this answer: only newer ones count.
			server = answer.items.filter(
				(item) => !(isRead(item, ledger) || stale.has(item.id))
			).length;
		} else {
			const readHere = answer.items.filter(
				(item) =>
					item.readAt === null &&
					(isRead(item, ledger) ||
						ledger.dismissed.has(item.id) ||
						stale.has(item.id))
			).length;
			server = Math.max(0, answer.unread - readHere);
		}
	}
	const own = mergeNotifications(
		answer?.items ?? [],
		local,
		ledger,
		queueSeen
	).filter((item) => isLocalNotification(item) && !isRead(item, ledger)).length;
	return server + own;
}

/**
 * What a notice that popped a card is remembered by. A ready match is told
 * twice, by the site's own poll and by the API, under two ids; the hold's end
 * ties the two, so the second copy never pops the card again (after "Later").
 */
export function popKeys(item: RenownNotification): string[] {
	const ends = item.expiresAt ? Date.parse(item.expiresAt) : Number.NaN;
	return item.kind === "queue_ready" && !Number.isNaN(ends)
		? [`queue_ready@${ends}`]
		: [item.id];
}

/**
 * The notices that should pop a card now: unread, not dismissed or expired,
 * not popped before on this device, and new (or waiting for an answer).
 */
export function itemsToPop(
	items: readonly RenownNotification[],
	popped: ReadonlySet<string>,
	ledger: NotificationLedger,
	now: number
): RenownNotification[] {
	return items
		.filter(
			(item) =>
				!popKeys(item).some((key) => popped.has(key)) &&
				!ledger.dismissed.has(item.id) &&
				!isRead(item, ledger) &&
				!isExpired(item, now) &&
				(notificationKindInfo(item.kind).sticky ||
					now - Date.parse(item.createdAt) <= POP_FRESH_MS)
		)
		.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

/**
 * The cards waiting, oldest first, with the ones that are gone (answered,
 * dismissed, expired) taken out. `frontCard` says which one is on screen.
 */
export function liveCards(
	queue: readonly string[],
	items: readonly RenownNotification[],
	ledger: NotificationLedger,
	now: number
): RenownNotification[] {
	const byId = new Map(items.map((item) => [item.id, item]));
	return queue.flatMap((id) => {
		const item = byId.get(id);
		return item && !ledger.dismissed.has(id) && !isExpired(item, now)
			? [item]
			: [];
	});
}

/** What the next match's card (post-match-queue.tsx) has to say: a clock that
 * runs, an offer that can wait, or nothing. */
export type LeadState = "clock" | "offer" | null;

/**
 * The one notice on screen (#319). A ready match comes first, then the next
 * match's running clock, then the oldest notice that waits for an answer,
 * then the next match's offer, then the newest piece of news. No `item`
 * means the next match's card has the place, when it has something to say.
 * `waiting` is how many more the bell holds.
 */
export function frontCard(
	cards: readonly RenownNotification[],
	lead: LeadState
): { item: RenownNotification | null; waiting: number } {
	let item = cards.find((card) => card.kind === "queue_ready") ?? null;
	if (!item && lead !== "clock") {
		item = cards.find((card) => notificationKindInfo(card.kind).sticky) ?? null;
	}
	if (!(item || lead)) {
		item = cards.at(-1) ?? null;
	}
	return { item, waiting: cards.length - (item ? 1 : 0) };
}

/** The cards left once the news is put away: those that need an answer. */
export function withoutNews(
	cards: readonly string[],
	items: readonly RenownNotification[]
): string[] {
	const sticky = new Set(
		items
			.filter((item) => notificationKindInfo(item.kind).sticky)
			.map((item) => item.id)
	);
	return cards.filter((id) => sticky.has(id));
}

export function filterByCategory(
	items: readonly RenownNotification[],
	filter: NotificationFilter
): RenownNotification[] {
	return filter === "all"
		? [...items]
		: items.filter(
				(item) => notificationKindInfo(item.kind).category === filter
			);
}

/** Notices per category, for the filter chips: only categories with any. */
export function categoryCounts(
	items: readonly RenownNotification[]
): Partial<Record<NotificationCategory, number>> {
	const counts: Partial<Record<NotificationCategory, number>> = {};
	for (const item of items) {
		const { category } = notificationKindInfo(item.kind);
		counts[category] = (counts[category] ?? 0) + 1;
	}
	return counts;
}

/** The card's buttons: its own, or the kind's when it brings none. */
export function cardActions(item: RenownNotification): NotificationAction[] {
	return item.actions.length > 0
		? [...item.actions]
		: defaultNotificationActions(item.kind);
}

/** Keeps the newest `REMEMBERED_MAX` ids, in order, without repeats. */
export function remember(
	ids: readonly string[],
	add: readonly string[]
): string[] {
	const next = [...ids.filter((id) => !add.includes(id)), ...add];
	return next.slice(Math.max(0, next.length - REMEMBERED_MAX));
}

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function timeAgo(iso: string, now: number): string {
	const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
	if (seconds < 60) {
		return "just now";
	}
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) {
		return `${minutes} min ago`;
	}
	const hours = Math.round(minutes / 60);
	if (hours < 24) {
		return `${hours} h ago`;
	}
	const days = Math.round(hours / 24);
	return `${days} day${days === 1 ? "" : "s"} ago`;
}

/** A site path or https link only: anything else is not followed. */
export function safeLink(link: string | null): string | null {
	if (!link) {
		return null;
	}
	return /^\/(?!\/)/.test(link) || link.startsWith("https://") ? link : null;
}

const KIND_ICONS: Readonly<Record<NotificationKind, string>> = {
	achievement: "/assets/renown/medals/giant-slayer.webp",
	announcement: "/assets/renown/logo/rosette-round-256.png",
	badge: "/assets/renown/medals/season-finisher.webp",
	chat_mention: "/assets/tf2/class-scout.png",
	community_goal: "/assets/tf2/mvm-credits.webp",
	contract_complete: "/assets/tf2/contracker-shell.png",
	honor: "/assets/renown/medals/hold-the-line.webp",
	item_received: "/assets/renown/currency/australium-bar.png",
	level_up: "/assets/tf2/badges/level-25.webp",
	party_invite: "/assets/tf2/class-soldier.png",
	party_joined: "/assets/tf2/class-heavy.png",
	party_left: "/assets/tf2/class-heavy.png",
	party_leader: "/assets/tf2/class-soldier.png",
	party_removed: "/assets/tf2/class-heavy.png",
	queue_left: "/assets/tf2/class-heavy.png",
	queue_ready: "/assets/tf2/mvm-tab.png",
	recruit_joined: "/assets/renown/logo/rosette-round-128.png",
	surge_starting: "/assets/tf2/casual-xp-breakdown.png",
	trade_accepted:
		"/assets/renown/tf/icons/backpack/crafting/token_primary.webp",
	trade_countered:
		"/assets/renown/tf/icons/backpack/crafting/token_secondary.webp",
	trade_declined: "/assets/renown/tf/icons/backpack/crafting/token_melee.webp",
	trade_invite: "/assets/renown/tf/icons/backpack/crafting/token_pda.webp",
	trade_offer: "/assets/renown/tf/icons/backpack/crafting/token_primary.webp",
};

/** The time left on a card that waits for an answer: 9:37, then 45s. */
export function fuseTime(seconds: number): string {
	return seconds < 60
		? `${seconds}s`
		: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The card's picture: its own, or its kind's. */
export function notificationIcon(item: RenownNotification): string {
	return item.icon ?? KIND_ICONS[item.kind];
}

/** The site sound for a kind (names from sound.ts). */
export function notificationSound(
	kind: NotificationKind
): "item-pick" | "join" | "level-up" | "medal" | "notify" {
	if (kind === "level_up") {
		return "level-up";
	}
	switch (notificationKindInfo(kind).sound) {
		case "item":
			return "item-pick";
		case "achievement":
			return "medal";
		case "alert":
			// TF2's matchmaking: ui/mm_queue on entering the queue, ui/mm_join
			// when the match is found.
			return kind === "queue_ready" ? "join" : "notify";
		default:
			return "notify";
	}
}
