"use client";

// Which held slot TF2 was last opened for, kept on this device.

const OPENED_KEY = "renown:queue-opened";

/**
 * Whether TF2 was opened for this slot before, by this tab or another one.
 * Every tab of the portal shares the storage, so two open tabs open TF2 once.
 */
export function openedBefore(key: string): boolean {
	try {
		if (window.localStorage.getItem(OPENED_KEY) === key) {
			return true;
		}
		window.localStorage.setItem(OPENED_KEY, key);
	} catch {
		// Storage can be off; the callers still open it once per page.
	}
	return false;
}
