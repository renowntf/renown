// The browser notifications already on screen, seen from an open page
// (public/sw/push.js shows them). What the merc read, dismissed or answered
// on the site leaves the phone's list too, and a message that arrives while
// the merc looks at the site shows there as a card instead.

import type { RenownNotification } from "@renown/game-data";

import {
	isRead,
	type NotificationLedger,
} from "@/components/notifications/notification-view";

/** What the worker keeps with each notification. */
export interface ShownPush {
	/** When it was made, ISO time. */
	at: string;
	/** Its id in the bell. */
	id: string;
}

/**
 * Whether the site is done with a notification: it was read, or the bell's
 * list, asked at `serverTime`, has it no more (dismissed, over, too old). One
 * made after that is left alone: the list could not have it yet.
 */
export function isDone(
	shown: ShownPush,
	items: readonly RenownNotification[],
	ledger: NotificationLedger,
	serverTime: string
): boolean {
	const item = items.find((one) => one.id === shown.id);
	return item
		? isRead(item, ledger)
		: Date.parse(shown.at) <= Date.parse(serverTime);
}

function readShown(data: unknown): ShownPush | null {
	const { at, id } = (data ?? {}) as Partial<Record<keyof ShownPush, unknown>>;
	return typeof at === "string" && typeof id === "string" ? { at, id } : null;
}

/** The notifications on screen; none where the browser has no such thing. */
async function shownPushes(): Promise<Notification[]> {
	if (
		!("serviceWorker" in navigator && "Notification" in window) ||
		Notification.permission !== "granted"
	) {
		return [];
	}
	const registration = await navigator.serviceWorker.getRegistration("/");
	return (await registration?.getNotifications()) ?? [];
}

/** Closes what the site is done with, while the merc looks at the site. */
export async function clearDonePushes(
	items: readonly RenownNotification[],
	ledger: NotificationLedger,
	serverTime: string
): Promise<void> {
	if (document.visibilityState !== "visible") {
		return;
	}
	for (const shown of await shownPushes().catch(() => [])) {
		const push = readShown(shown.data);
		if (push && isDone(push, items, ledger, serverTime)) {
			shown.close();
		}
	}
}

/** At sign-out nothing of this merc stays on screen. */
export async function clearAllPushes(): Promise<void> {
	for (const shown of await shownPushes().catch(() => [])) {
		shown.close();
	}
}

/**
 * Answers the worker while this page is in front of the merc, and runs
 * `refresh` so the notification shows as a card here.
 */
export function answerPushes(refresh: () => void): () => void {
	if (!("serviceWorker" in navigator)) {
		return () => undefined;
	}
	const { serviceWorker } = navigator;
	const onMessage = (event: MessageEvent) => {
		if (event.data?.type === "renown:notification") {
			event.ports[0]?.postMessage(true);
			refresh();
		}
	};
	serviceWorker.addEventListener("message", onMessage);
	return () => serviceWorker.removeEventListener("message", onMessage);
}
