// One event can come as two notices: the site's own, made from the trade and
// party polls, and the API's. Reading one or putting it away counts for the
// other too, or the second would take the place of the first. No markup and
// no requests live here.

import type { NotificationKind, RenownNotification } from "@renown/game-data";

import {
	eventKeys,
	isLocalNotification,
	LOCAL_ID_PREFIX,
	type NotificationLedger,
} from "./notification-view";

/** The site's own notices of the party poll. The same party or server can
 * have a new one later, under the same id. */
const PARTY_STATES = [
	`${LOCAL_ID_PREFIX}party_invite:`,
	`${LOCAL_ID_PREFIX}queue_ready:`,
] as const;

/** True for the site's and the API's notice of one event. Two of the API's
 * are two notices, whatever they are about. */
function areCopies(a: RenownNotification, b: RenownNotification): boolean {
	if (isLocalNotification(a) === isLocalNotification(b)) {
		return false;
	}
	const keys = new Set(eventKeys(a));
	return eventKeys(b).some((key) => keys.has(key));
}

/** These ids, and those of every known copy of the same events. */
export function withCopies(
	ids: readonly string[],
	known: readonly RenownNotification[]
): string[] {
	const named = known.filter((item) => ids.includes(item.id));
	const copies = known.filter((item) =>
		named.some((other) => areCopies(item, other))
	);
	return [...new Set([...ids, ...copies.map((item) => item.id)])];
}

/** An offer and a counter offer say the same: an offer waits for you. */
function news(kind: NotificationKind): string {
	return kind === "trade_countered" ? "trade_offer" : kind;
}

/**
 * The API's notices whose copy the site made first and the merc has already
 * marked (`marked`: read or put away). Only the same news: an offer that was
 * put away does not hide that it was declined.
 */
export function lateCopies(
	server: readonly RenownNotification[],
	states: readonly RenownNotification[],
	marked: ReadonlySet<string>
): string[] {
	const done = states.filter((item) => marked.has(item.id));
	return server
		.filter(
			(item) =>
				!marked.has(item.id) &&
				done.some(
					(own) => news(own.kind) === news(item.kind) && areCopies(own, item)
				)
		)
		.map((item) => item.id);
}

/**
 * The marks without those of the party poll's notices that are over (`next`
 * is every state it has now), so the next invite to the same party or the
 * next match on the same server shows again.
 */
export function withoutOldMarks(
	ledger: NotificationLedger,
	next: readonly RenownNotification[]
): NotificationLedger {
	const now = new Set(next.map((item) => item.id));
	const keep = (id: string) =>
		now.has(id) || !PARTY_STATES.some((head) => id.startsWith(head));
	return {
		...ledger,
		dismissed: new Set([...ledger.dismissed].filter(keep)),
		read: new Set([...ledger.read].filter(keep)),
	};
}
