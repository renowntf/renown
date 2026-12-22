"use client";

// Notifications, as the site talks to the API about them
// (GET /api/renown/notifications, see game-data notifications.ts). One store
// is shared by the bell, the banner and the card stack, and one poll feeds
// it: every 30 seconds, every 8 with the list open, never while the tab is
// hidden. Reading and dismissing show at once and are sent after. Which ids
// already popped a card is kept on this device, so a reload does not replay
// them.

import { env } from "@renown/env/web";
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
	carryCards,
	EMPTY_LEDGER,
	isLocalNotification,
	itemsToPop,
	keepFirstSeen,
	liveCards,
	mergeNotifications,
	type NotificationLedger,
	popKeys,
	remember,
	unreadCount,
	withoutNews,
} from "./notifications/notification-view";

const IDLE_MS = 30_000;
const OPEN_MS = 8000;
/** An API from before notifications answers 404. Ask again much later. */
const CLOSED_MS = 5 * 60_000;
const ERROR_MS = 60_000;
/** Moments the site saw itself (a merc joined) kept for the list. */
const EVENTS_MAX = 20;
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
	cards: readonly string[];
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
	cards: [],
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
let restored = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

interface Saved {
	allReadAt: number | null;
	dismissed: string[];
	popped: string[];
	read: string[];
}

function restore() {
	if (restored || typeof window === "undefined") {
		return;
	}
	restored = true;
	try {
		const saved = JSON.parse(
			window.localStorage.getItem(STORE_KEY) ?? "null"
		) as Partial<Saved> | null;
		const list = (value: unknown) =>
			Array.isArray(value)
				? value.filter((id): id is string => typeof id === "string")
				: [];
		if (saved && typeof saved === "object") {
			state = {
				...state,
				ledger: {
					allReadAt:
						typeof saved.allReadAt === "number" ? saved.allReadAt : null,
					dismissed: new Set(list(saved.dismissed)),
					read: new Set(list(saved.read)),
				},
				popped: list(saved.popped),
			};
		}
	} catch {
		// Private mode or a value this code did not write: start fresh.
	}
}

function persist() {
	const saved: Saved = {
		allReadAt: state.ledger.allReadAt,
		dismissed: remember([], [...state.ledger.dismissed]),
		popped: [...state.popped],
		read: remember([], [...state.ledger.read]),
	};
	try {
		window.localStorage.setItem(STORE_KEY, JSON.stringify(saved));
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

/** Changes the store, pops cards for anything new, and tells the screens. */
function update(change: (current: StoreState) => StoreState) {
	const now = Date.now();
	let next = { ...change(state), now };
	const items = allItems(next);
	// A card whose notice the API's copy replaced stays, under the new id.
	next = {
		...next,
		cards: carryCards(
			next.cards,
			[...(next.answer?.items ?? []), ...next.states, ...next.events],
			items
		),
	};
	const fresh = itemsToPop(
		items,
		new Set(next.popped),
		next.ledger,
		now
	);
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
	state = next;
	persist();
	for (const listener of listeners) {
		listener();
	}
	if (next.answer) {
		void clearDonePushes(items, next.ledger, next.answer.serverTime);
	}
}

async function send(path: string, body: unknown): Promise<void> {
	await fetch(
		new URL(`/api/renown/notifications${path}`, env.NEXT_PUBLIC_SERVER_URL),
		{
			body: JSON.stringify(body),
			credentials: "include",
			headers: { "Content-Type": "application/json" },
			method: "POST",
		}
	).catch(() => undefined);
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
	dismiss(ids: readonly string[]) {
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
			void send("/dismiss", { ids: toSend });
		}
	},
	markAllRead() {
		const at = Date.now();
		update((current) => ({
			...current,
			ledger: { ...current.ledger, allReadAt: at },
		}));
		void send("/read", { all: true }).then(() => refreshNow?.());
	},
	markRead(ids: readonly string[]) {
		update((current) => ({
			...current,
			ledger: {
				...current.ledger,
				read: new Set([...current.ledger.read, ...ids]),
			},
		}));
		const toSend = serverIds(ids);
		if (toSend.length > 0) {
			void send("/read", { ids: toSend });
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
			queueSeen,
			states: keepFirstSeen(current.states, next),
		}));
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
 * Runs the one poll. Mount it once, where the session is known. While
 * `enabled` is false (signed out, offline) it asks nothing.
 */
export function useNotificationsPoll(enabled: boolean) {
	const listOpen = useSyncExternalStore(
		subscribe,
		() => state.listOpen,
		() => false
	);
	useEffect(() => {
		restore();
		if (!enabled) {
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
				const response = await fetch(
					new URL("/api/renown/notifications", env.NEXT_PUBLIC_SERVER_URL),
					{
						cache: "no-store",
						credentials: "include",
						signal: controller.signal,
					}
				);
				const answer = response.ok
					? parseNotificationsAnswer(await response.json().catch(() => null))
					: null;
				if (answer) {
					update((current) => ({ ...current, answer, status: "ready" }));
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
	}, [enabled, listOpen]);
}

export interface NotificationsView {
	announcements: NotificationsAnswer["announcements"];
	/** The cards waiting, oldest first; one is on screen (`frontCard`). */
	cards: RenownNotification[];
	items: RenownNotification[];
	ledger: NotificationLedger;
	listOpen: boolean;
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
			cards: liveCards(current.cards, items, current.ledger, current.now),
			items,
			ledger: current.ledger,
			listOpen: current.listOpen,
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
