// One event can come as two notices: the site's own, made from the trade and
// party polls, and the API's. Reading one or putting it away counts for the
// other too, or the second would take the place of the first. No markup and
// no requests live here.

import type {
	NotificationKind,
	NotificationsAnswer,
	RenownNotification,
} from "@renown/game-data";

import type { CardKeys } from "./notification-pops";
import {
	carryCards,
	eventKeys,
	isLocalNotification,
	isRead,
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

/** The site dates a join when its party poll sees it: after the API did, but
 * for this much between the two clocks. */
const CLOCK_SLACK_MS = 5000;
/** How soon after the API's notice the site makes its own of the same join. */
const JOIN_SEEN_MS = 60_000;

/** The site's own id of a join: local:party_joined:<party>:<merc>:<time>. */
const JOIN_ID = new RegExp(`^${LOCAL_ID_PREFIX}(party_joined:.+):(\\d+)$`);

/**
 * The API's notices of joins that the site told first and that are marked
 * here (`marked`: popped, read or put away). The site's id says who joined and
 * when, so this works after a reload too, when its notice is gone. The same
 * merc's next join is newer than the mark, so it is told again.
 */
export function joinCopies(
	server: readonly RenownNotification[],
	marked: ReadonlySet<string>
): string[] {
	const joins = server.filter((item) => item.kind === "party_joined");
	if (joins.length === 0) {
		return [];
	}
	const copies = [...marked].flatMap((id) => {
		const [, event = "", at] = JOIN_ID.exec(id) ?? [];
		const until = Number(at) + CLOCK_SLACK_MS;
		// The last join the site can have seen then.
		const [newest] = joins
			.filter(
				(item) =>
					eventKeys(item).includes(event) && Date.parse(item.createdAt) <= until
			)
			.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
		return newest && !marked.has(newest.id) ? [newest.id] : [];
	});
	return [...new Set(copies)];
}

/** The mark of a party invite that the site told: party_invite:<party>@<time>. */
const INVITE_MARK = /^party_invite:(.+)@(\d+)$/;

/**
 * The API's notices of party invites that the site told first (`popped`). The
 * mark says which party and when, so a later invite to it is told again.
 */
export function inviteCopies(
	server: readonly RenownNotification[],
	popped: ReadonlySet<string>
): string[] {
	const copies = [...popped].flatMap((mark) => {
		const [, partyId, at] = INVITE_MARK.exec(mark) ?? [];
		const until = Number(at) + CLOCK_SLACK_MS;
		return server
			.filter(
				(item) =>
					item.kind === "party_invite" &&
					item.data.partyId === partyId &&
					Date.parse(item.createdAt) <= until &&
					!popped.has(item.id)
			)
			.map((item) => item.id);
	});
	return [...new Set(copies)];
}

/**
 * The card keys once the API's copies took over (`carryCards`): a card goes on
 * as it was under the new id. Other news about the same thing (your offer was
 * declined) is a new card.
 */
export function carryKeys(
	keys: CardKeys,
	cards: readonly string[],
	known: readonly RenownNotification[],
	items: readonly RenownNotification[]
): CardKeys {
	const kinds = new Map(known.map((item) => [item.id, news(item.kind)]));
	const carried = cards.flatMap((id) => {
		const [to = id] = carryCards([id], known, items);
		return to !== id && !cards.includes(to) && kinds.get(to) === kinds.get(id)
			? [[to, keys[id] ?? id] as const]
			: [];
	});
	return { ...keys, ...Object.fromEntries(carried) };
}

/** The site's own notices of joins whose API notice was put away before the
 * party poll saw them. */
function lateOwnJoins(
	server: readonly RenownNotification[],
	events: readonly RenownNotification[],
	dismissed: ReadonlySet<string>
): string[] {
	const away = server.filter(
		(item) => item.kind === "party_joined" && dismissed.has(item.id)
	);
	return away.flatMap((item) => {
		const [first] = events
			.filter((own) => {
				const after = Date.parse(own.createdAt) - Date.parse(item.createdAt);
				return (
					areCopies(own, item) &&
					after >= -CLOCK_SLACK_MS &&
					after <= JOIN_SEEN_MS
				);
			})
			.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
		return first && !dismissed.has(first.id) ? [first.id] : [];
	});
}

/**
 * The marks once the second copy of a notice that was read or put away has
 * the same ones. `dismissed` and `read` are the API's copies among them, for
 * the API to know too. `states` and `events` are the site's own notices.
 */
export function lateMarks(
	server: readonly RenownNotification[],
	states: readonly RenownNotification[],
	events: readonly RenownNotification[],
	ledger: NotificationLedger
): { dismissed: string[]; ledger: NotificationLedger; read: string[] } {
	const dismissed = [
		...lateCopies(server, states, ledger.dismissed),
		...joinCopies(server, ledger.dismissed),
	];
	const read = [
		...lateCopies(server, states, ledger.read),
		...joinCopies(server, ledger.read),
	];
	const own = lateOwnJoins(server, events, ledger.dismissed);
	return dismissed.length + read.length + own.length > 0
		? {
				dismissed,
				ledger: {
					...ledger,
					dismissed: new Set([...ledger.dismissed, ...dismissed, ...own]),
					read: new Set([...ledger.read, ...read]),
				},
				read,
			}
		: { dismissed, ledger, read };
}

export interface MissedMarks {
	/** The API still counts notices as unread that "Mark all read" covered. */
	allRead?: boolean;
	dismissed: string[];
	read: string[];
}

/**
 * The marks made here that this answer shows the API does not have: their
 * request was lost with the connection. They go out again.
 */
export function missedMarks(
	answer: Pick<NotificationsAnswer, "items" | "unread">,
	ledger: NotificationLedger
): MissedMarks {
	const dismissed = answer.items.filter((item) =>
		ledger.dismissed.has(item.id)
	);
	const unread = answer.items.filter((item) => item.readAt === null);
	const read = unread.filter(
		(item) => isRead(item, ledger) && !ledger.dismissed.has(item.id)
	);
	// The answer lists the newest only. What it leaves out is older than all it
	// lists, so it was marked too when one of those is from before the mark.
	const reaches = answer.items.some(
		(item) =>
			ledger.allReadAt !== null &&
			Date.parse(item.createdAt) <= ledger.allReadAt
	);
	return {
		allRead:
			reaches &&
			answer.unread > unread.length &&
			unread.every((item) => isRead(item, ledger)),
		dismissed: dismissed.map((item) => item.id),
		read: read.map((item) => item.id),
	};
}

/**
 * What the store holds once a party invite is over (`next` is every state it
 * has now, `states` those before): the site's id of it no longer counts as
 * told, and the API's notice of it goes at once. The next invite to the same
 * party then shows right away, not when the bell is read again (#970).
 */
export function endPartyInvites<
	Answer extends Pick<NotificationsAnswer, "items" | "unread">,
>(
	{
		answer,
		popped,
		states,
	}: {
		answer: Answer | null;
		popped: readonly string[];
		states: readonly RenownNotification[];
	},
	next: readonly RenownNotification[]
): { answer: Answer | null; popped: readonly string[] } {
	const now = new Set(next.map((item) => item.id));
	const told = popped.filter(
		(id) => now.has(id) || !id.startsWith(PARTY_STATES[0])
	);
	const parties = states
		.filter((item) => item.kind === "party_invite" && !now.has(item.id))
		.map((item) => item.data.partyId);
	const over = (answer?.items ?? []).filter(
		(item) =>
			item.kind === "party_invite" && parties.includes(item.data.partyId)
	);
	if (!answer || over.length === 0) {
		return { answer, popped: told };
	}
	const unread = over.filter((item) => item.readAt === null).length;
	return {
		answer: {
			...answer,
			items: answer.items.filter((item) => !over.includes(item)),
			unread: Math.max(0, answer.unread - unread),
		},
		popped: told,
	};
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
