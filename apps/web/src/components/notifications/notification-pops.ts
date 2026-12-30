// Which notices pop a card, and which card shows a notice: one event is told
// twice, by the site's own polls and by the API, and pops once. No markup and
// no requests live here.

import type { RenownNotification } from "@renown/game-data";
import { notificationKindInfo } from "@renown/game-data";

import {
	isExpired,
	isLocalNotification,
	isRead,
	type NotificationLedger,
	POP_FRESH_MS,
} from "./notification-view";

/** The mark that the site's and the API's notice of one event share, or null.
 * An offer is told again later ("Trade offer waits"), so its mark has its
 * time. The site's own of a party invite has the time it was seen, which
 * `inviteCopies` (notification-copies.ts) finds the API's by. */
function sharedKey(item: RenownNotification): string | null {
	const { data, kind } = item;
	const made = Date.parse(item.createdAt);
	switch (kind) {
		case "trade_countered":
		case "trade_offer":
			return data.offerId ? `trade_offer:${data.offerId}@${made}` : null;
		case "trade_accepted":
		case "trade_declined":
			return data.offerId ? `${kind}:${data.offerId}` : null;
		case "trade_invite":
			return data.inviteId ? `${kind}:${data.inviteId}` : null;
		case "party_invite":
			return data.partyId && isLocalNotification(item)
				? `${kind}:${data.partyId}@${made}`
				: null;
		default:
			return null;
	}
}

/**
 * What a notice that popped a card is remembered by. An event is told twice,
 * by the site's own poll and by the API, under two ids; the key they share
 * ties the two, so the second copy never pops the card again. A ready match
 * is known by the hold's end alone (after "Later").
 */
export function popKeys(item: RenownNotification): string[] {
	const ends = item.expiresAt ? Date.parse(item.expiresAt) : Number.NaN;
	if (item.kind === "queue_ready" && !Number.isNaN(ends)) {
		return [`queue_ready@${ends}`];
	}
	const shared = sharedKey(item);
	return shared ? [item.id, shared] : [item.id];
}

/** Which card shows a notice, by the notice's id. A card keeps its key when
 * the API's copy takes over, so it is not drawn, timed or rung again. */
export type CardKeys = Readonly<Record<string, string>>;

/** The keys of the cards now: `popped` just came up, `before` were there. */
export function cardKeysOf(
	keys: CardKeys,
	before: readonly string[],
	cards: readonly string[],
	popped: readonly RenownNotification[]
): CardKeys {
	const fresh = new Map(
		popped
			.filter((item) => !before.includes(item.id))
			.map((item) => [item.id, popKeys(item).at(-1) ?? item.id])
	);
	return Object.fromEntries(
		cards.map((id) => [id, fresh.get(id) ?? keys[id] ?? id])
	);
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
