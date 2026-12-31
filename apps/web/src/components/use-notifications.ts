"use client";

// Notifications, as the site talks to the API about them
// (GET /api/renown/notifications, see game-data notifications.ts). One store
// is shared by the bell, the banner and the card stack, and one poll feeds
// it: every 30 seconds, every 8 with the list open, never while the tab is
// hidden. Reading and dismissing show at once and are sent after, and again
// when the next answer shows that they were lost. Which ids popped a card is
// kept on this device, so a reload replays none.

import type {
	NotificationsAnswer,
	RenownNotification,
} from "@renown/game-data";
import {
	ANNOUNCEMENT_ID_PREFIX,
	parseNotificationsAnswer,
} from "@renown/game-data";
import { useEffect, useMemo, useSyncExternalStore } from "react";

import { answerPushes, clearDonePushes } from "@/lib/push/push-shown";
import {
	carryKeys,
	endPartyInvites,
	inviteCopies,
	joinCopies,
	lateMarks,
	missedMarks,
	withCopies,
	withoutOldMarks,
} from "./notifications/notification-copies";
import { readMarks, writeMarks } from "./notifications/notification-marks";
import {
	type CardKeys,
	cardKeysOf,
	itemsToPop,
	popKeys,
} from "./notifications/notification-pops";
import {
	askNotifications,
	sendMarks,
	sendMissedMarks,
} from "./notifications/notification-requests";
import {
	carryCards,
	EMPTY_LEDGER,
	endedInviteNotices,
	isLocalNotification,
	keepFirstSeen,
	liveCards,
	markedAllRead,
	mergeNotifications,
	type NotificationLedger,
	remember,
	unreadCount,
	withoutNews,
} from "./notifications/notification-view";
import { askSiteTime, siteNow } from "./site-clock";

const IDLE_MS = 30_000;
const OPEN_MS = 8000;
/** An API from before notifications answers 404. Ask again much later. */
const CLOSED_MS = 5 * 60_000;
const ERROR_MS = 60_000;
/** Moments the site saw itself (a merc joined) kept for the list. */
const EVENTS_MAX = 20;
/** Live trade invites that are over, kept until the API's notice comes. */
const ENDED_MAX = 20;
const STORE_KEY = "renown:notifications";

export type NotificationsStatus =
	/** Not asked: signed out, or before the session is known. */
	| "off"
	| "loading"
	| "ready"
	/** The API has no notifications yet: the site's own still show. */
	| "closed"
	/** The API says nobody is signed in: no bell. */
	| "guest"
	| "error";

interface StoreState {
	answer: NotificationsAnswer | null;
	cardKeys: CardKeys;
	cards: readonly string[];
	/** Live trades whose invite is over: the notices of it go. */
	endedInvites: readonly string[];
	events: readonly RenownNotification[];
	ledger: NotificationLedger;
	listOpen: boolean;
	now: number;
	popped: readonly string[];
	/** The site knows the merc's queue, so it tells a ready match itself. */
	queueSeen: boolean;
	states: readonly RenownNotification[];
	status: NotificationsStatus;
}

const INITIAL: StoreState = {
	answer: null,
	cardKeys: {},
	cards: [],
	endedInvites: [],
	events: [],
	ledger: EMPTY_LEDGER,
	listOpen: false,
	now: 0,
	popped: [],
	queueSeen: false,
	states: [],
	status: "off",
};

let state: StoreState = INITIAL;
/** Whose notices these are. */
let owner: string | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** Shows the notices of this merc from now on. Another merc's, from before
 * in this browser, are gone: their marks would call new notices read. */
function show(merc: string) {
	if (owner === merc) {
		return;
	}
	owner = merc;
	let saved: string | null = null;
	try {
		saved = window.localStorage.getItem(STORE_KEY);
	} catch {
		// Private mode: start fresh.
	}
	state = {
		...state,
		...readMarks(saved, merc),
		answer: null,
		cards: [],
		events: [],
		status: "off",
	};
}

function persist() {
	// Before the merc is known there is nothing to keep.
	if (!owner) {
		return;
	}
	try {
		window.localStorage.setItem(STORE_KEY, writeMarks(state, owner));
	} catch {
		// Nowhere to keep it: it holds until the page is closed.
	}
}

/** Every notice, the API's and the site's own, newest first. */
function allItems(current: StoreState): RenownNotification[] {
	return mergeNotifications(
		current.answer?.items ?? [],
		[...current.states, ...current.events],
		current.ledger,
		current.queueSeen
	);
}

/** Every notice held, before copies and dismissed ones are taken out. */
function known(current: StoreState): RenownNotification[] {
	return [
		...(current.answer?.items ?? []),
		...current.states,
		...current.events,
	];
}

/** Changes the store, pops cards for anything new, and tells the screens. */
function update(change: (current: StoreState) => StoreState) {
	const now = siteNow();
	let next = { ...change(state), now };
	const ended = endedInviteNotices(
		[...(next.answer?.items ?? []), ...next.states],
		next.endedInvites,
		next.ledger
	);
	if (ended.length > 0) {
		next = {
			...next,
			ledger: {
				...next.ledger,
				dismissed: new Set([...next.ledger.dismissed, ...ended]),
			},
		};
		const listed = new Set(next.answer?.items.map((item) => item.id));
		const toSend = ended.filter((id) => listed.has(id));
		if (toSend.length > 0) {
			void sendMarks("/dismiss", { ids: toSend });
		}
	}
	const server = next.answer?.items ?? [];
	const late = lateMarks(server, next.states, next.events, next.ledger);
	sendMissedMarks(late);
	next = {
		...next,
		ledger: late.ledger,
		popped: remember(next.popped, [
			...joinCopies(server, new Set(next.popped)),
			...inviteCopies(server, new Set(next.popped)),
		]),
	};
	const items = allItems(next);
	// A card whose notice the API's copy replaced stays, under the new id.
	const carried = carryCards(next.cards, known(next), items);
	next = {
		...next,
		cardKeys: carryKeys(next.cardKeys, next.cards, known(next), items),
		cards: carried,
	};
	const fresh = itemsToPop(items, new Set(next.popped), next.ledger, now);
	if (fresh.length > 0) {
		const ids = fresh.map((item) => item.id);
		next = {
			...next,
			cards: [...next.cards.filter((id) => !ids.includes(id)), ...ids].slice(
				-20
			),
			popped: remember(next.popped, fresh.flatMap(popKeys)),
		};
	}
	next = {
		...next,
		cardKeys: cardKeysOf(next.cardKeys, carried, next.cards, fresh),
	};
	state = next;
	persist();
	for (const listener of listeners) {
		listener();
	}
	if (next.answer) {
		void clearDonePushes(items, next.ledger, next.answer.serverTime);
	}
}

function serverIds(ids: readonly string[]): string[] {
	const local = new Set(
		[...state.states, ...state.events]
			.filter(isLocalNotification)
			.map((item) => item.id)
	);
	return ids.filter((id) => !local.has(id));
}

let refreshNow: (() => void) | null = null;

export const notificationActions = {
	closeCard(id: string) {
		update((current) => ({
			...current,
			cards: current.cards.filter((card) => card !== id),
		}));
	},
	dismiss(asked: readonly string[]) {
		const ids = withCopies(asked, known(state));
		update((current) => ({
			...current,
			cards: current.cards.filter((card) => !ids.includes(card)),
			ledger: {
				...current.ledger,
				dismissed: new Set([...current.ledger.dismissed, ...ids]),
			},
		}));
		const toSend = serverIds(ids);
		if (toSend.length > 0) {
			void sendMarks("/dismiss", { ids: toSend });
		}
	},
	markAllRead() {
		update((current) => ({
			...current,
			ledger: markedAllRead(current.ledger, current.answer, known(current)),
		}));
		void sendMarks("/read", { all: true }).then(() => refreshNow?.());
	},
	markRead(asked: readonly string[]) {
		const ids = withCopies(asked, known(state));
		update((current) => ({
			...current,
			ledger: {
				...current.ledger,
				read: new Set([...current.ledger.read, ...ids]),
			},
		}));
		const toSend = serverIds(ids);
		if (toSend.length > 0) {
			void sendMarks("/read", { ids: toSend });
		}
	},
	/** Puts the news away, the one on screen and those behind it: the bell
	 * keeps them. What needs an answer stays. */
	putNewsAway() {
		update((current) => ({
			...current,
			cards: withoutNews(current.cards, allItems(current)),
		}));
	},
	/** Asks again after a failed read, for the list's "Try again". */
	retry() {
		if (state.status === "error") {
			update((current) => ({ ...current, status: "loading" }));
		}
		refreshNow?.();
	},
	/** The open list shows every notice, so no news needs a card any more. */
	setListOpen(open: boolean) {
		update((current) => ({
			...current,
			cards: open
				? withoutNews(current.cards, allItems(current))
				: current.cards,
			listOpen: open,
		}));
	},
	/**
	 * The site's own notices that hold while their state lasts (an invite).
	 * `queueSeen`: they come from a known queue, so a ready match is told here.
	 */
	setLocal(next: readonly RenownNotification[], queueSeen = false) {
		update((current) => ({
			...current,
			...(queueSeen ? endPartyInvites(current, next) : {}),
			ledger: queueSeen
				? withoutOldMarks(current.ledger, next)
				: current.ledger,
			queueSeen,
			states: keepFirstSeen(current.states, next),
		}));
	},
	/** Invites to these live trades are over: their notices go, also one that
	 * the API sends later. */
	endInvites(ids: readonly string[]) {
		if (ids.some((id) => !state.endedInvites.includes(id))) {
			update((current) => ({
				...current,
				endedInvites: [...new Set([...current.endedInvites, ...ids])].slice(
					-ENDED_MAX
				),
			}));
		}
	},
	/** Moments the site saw itself, kept for the list. */
	addEvents(next: readonly RenownNotification[]) {
		if (next.length > 0) {
			update((current) => ({
				...current,
				events: [...next, ...current.events].slice(0, EVENTS_MAX),
			}));
		}
	},
};

/**
 * Runs the one poll. Mount it once, where the session is known. While `merc`
 * (the account's id) is null (signed out, offline) it asks nothing.
 */
export function useNotificationsPoll(merc: string | null) {
	const listOpen = useSyncExternalStore(
		subscribe,
		() => state.listOpen,
		() => false
	);
	useEffect(() => {
		if (merc) {
			show(merc);
		} else {
			update((current) => ({
				...current,
				answer: null,
				cards: [],
				queueSeen: false,
				states: [],
				status: "off",
			}));
			return;
		}
		const controller = new AbortController();
		let timer: number | undefined;
		async function load() {
			window.clearTimeout(timer);
			if (document.visibilityState === "hidden") {
				return;
			}
			let wait = listOpen ? OPEN_MS : IDLE_MS;
			try {
				const tellTime = askSiteTime();
				const response = await askNotifications(controller.signal);
				const answer = response.ok
					? parseNotificationsAnswer(await response.json().catch(() => null))
					: null;
				if (answer) {
					tellTime(answer.serverTime);
					const missed = missedMarks(answer, state.ledger);
					update((current) => ({ ...current, answer, status: "ready" }));
					sendMissedMarks(missed);
				} else if (response.status === 401) {
					update((current) => ({ ...current, answer: null, status: "guest" }));
					wait = CLOSED_MS;
				} else if (response.status === 404) {
					update((current) => ({ ...current, answer: null, status: "closed" }));
					wait = CLOSED_MS;
				} else {
					// A failed poll keeps the last list on screen.
					update((current) => ({
						...current,
						status: current.answer ? current.status : "error",
					}));
					wait = ERROR_MS;
				}
			} catch (error) {
				if (error instanceof Error && error.name === "AbortError") {
					return;
				}
				update((current) => ({
					...current,
					status: current.answer ? current.status : "error",
				}));
				wait = ERROR_MS;
			}
			timer = window.setTimeout(load, wait);
		}
		if (state.status === "off") {
			update((current) => ({ ...current, status: "loading" }));
		}
		refreshNow = () => void load();
		void load();
		document.addEventListener("visibilitychange", load);
		const stopAnswering = answerPushes(load);
		return () => {
			refreshNow = null;
			stopAnswering();
			controller.abort();
			window.clearTimeout(timer);
			document.removeEventListener("visibilitychange", load);
		};
	}, [merc, listOpen]);
}

export interface NotificationsView {
	announcements: NotificationsAnswer["announcements"];
	/** Which card shows a notice: the same for both copies of one event. */
	cardKeys: CardKeys;
	/** The cards waiting, oldest first; one is on screen (`frontCard`). */
	cards: RenownNotification[];
	items: RenownNotification[];
	ledger: NotificationLedger;
	listOpen: boolean;
	/** When the store last changed: what ages and end times are read against. */
	now: number;
	status: NotificationsStatus;
	unread: number;
}

/** The shared notifications, for any screen. Empty until the poll runs. */
export function useNotifications(): NotificationsView {
	const current = useSyncExternalStore(
		subscribe,
		() => state,
		() => INITIAL
	);
	return useMemo(() => {
		const items = allItems(current);
		return {
			announcements: (current.answer?.announcements ?? []).filter(
				(announcement) =>
					!current.ledger.dismissed.has(
						`${ANNOUNCEMENT_ID_PREFIX}${announcement.id}`
					)
			),
			cardKeys: current.cardKeys,
			cards: liveCards(current.cards, items, current.ledger, current.now),
			items,
			ledger: current.ledger,
			listOpen: current.listOpen,
			now: current.now,
			status: current.status,
			unread: unreadCount(
				current.answer,
				[...current.states, ...current.events],
				current.ledger,
				current.queueSeen
			),
		};
	}, [current]);
}
