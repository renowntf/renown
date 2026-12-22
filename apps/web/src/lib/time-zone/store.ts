// The time zone every time on the site is shown in. Times are stored in UTC;
// a merc's own pick (their account, kept here so a page opens in it) wins,
// else it is Auto: the browser's zone, read again when the page comes back to
// the front, so it follows them when they travel.
//
// Pass the zone on to the formatters in format.ts as an argument, so a view
// draws again when it changes.

import { isTimeZone } from "@renown/game-data";
import { useSyncExternalStore } from "react";

const TIME_ZONE_KEY = "renown:time-zone";
const SERVER_ZONE = "UTC";

let choice: string | null = null;
let device: string | null = null;
let watching = false;
const listeners = new Set<() => void>();

function readChoice(): string | null {
	try {
		const kept = window.localStorage.getItem(TIME_ZONE_KEY);
		// A zone this browser does not know would throw in every formatter.
		return isTimeZone(kept) ? kept : null;
	} catch {
		// Private mode: nothing kept.
		return null;
	}
}

function writeChoice(zone: string | null) {
	try {
		if (zone === null) {
			window.localStorage.removeItem(TIME_ZONE_KEY);
		} else {
			window.localStorage.setItem(TIME_ZONE_KEY, zone);
		}
	} catch {
		// Nowhere to keep it: it still holds until the page closes.
	}
}

function readDevice(): string {
	return new Intl.DateTimeFormat().resolvedOptions().timeZone || SERVER_ZONE;
}

function change(nextChoice: string | null, nextDevice: string) {
	if (nextChoice === choice && nextDevice === device) {
		return;
	}
	choice = nextChoice;
	device = nextDevice;
	for (const listener of listeners) {
		listener();
	}
}

function readAgain() {
	change(choice, readDevice());
}

function start() {
	if (watching) {
		return;
	}
	watching = true;
	choice = readChoice();
	device = readDevice();
	window.addEventListener("focus", readAgain);
	document.addEventListener("visibilitychange", readAgain);
	window.addEventListener("storage", (event) => {
		if (event.key === TIME_ZONE_KEY) {
			change(readChoice(), readDevice());
		}
	});
}

/** The browser's own zone: what Auto shows. */
export function browserTimeZone(): string {
	if (typeof window === "undefined") {
		return SERVER_ZONE;
	}
	start();
	return device ?? SERVER_ZONE;
}

/** The zone to show times in now, for code outside a component. */
export function currentTimeZone(): string {
	const own = browserTimeZone();
	return choice ?? own;
}

/** Takes the account's pick; null is Auto. */
export function setAccountTimeZone(zone: string | null) {
	const own = browserTimeZone();
	const next = isTimeZone(zone) ? zone : null;
	if (next !== choice) {
		writeChoice(next);
	}
	change(next, own);
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function serverZone(): string {
	return SERVER_ZONE;
}

/** The zone to show times in. UTC in the server's HTML, where a time must
 * wait for useTimeZoneKnown(). */
export function useTimeZone(): string {
	return useSyncExternalStore(subscribe, currentTimeZone, serverZone);
}

/** The browser's own zone, for the setting's Auto line. */
export function useBrowserTimeZone(): string {
	return useSyncExternalStore(subscribe, browserTimeZone, serverZone);
}

/** False in the server's HTML and while it hydrates: a time drawn then keeps
 * its place but stays hidden, so no wrong hour ever shows. */
export function useTimeZoneKnown(): boolean {
	return useSyncExternalStore(
		subscribe,
		() => true,
		() => false
	);
}
