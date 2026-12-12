"use client";

// The game's "!" marks, the way every game's menu shows what is new and what
// waits for you. Two kinds feed one mark:
// - New: a screen the player has never opened (a tab, an Items page). Kept on
//   this device; the mark goes the first time the screen opens.
// - Waiting: something on a screen asks for the player (pass rewards to
//   claim, a birthday crate or a friend's cake). Published by
//   tab-marks-watch.tsx while it is true, whether or not the screen was seen.
// The server and the first browser pass show no marks, so the page hydrates
// the same; they appear right after.

import { useSyncExternalStore } from "react";

import type { PortalTab, TabEntry } from "./tabs";

const KEY = "renown.seen";

export interface Marks {
	/** The screens opened on this device; null until the browser reads it. */
	seen: ReadonlySet<string> | null;
	/** What waits for the player: "pass", "gifts". */
	waiting: ReadonlySet<string>;
}

const NONE: Marks = { seen: null, waiting: new Set() };

let current: Marks | null = null;
const listeners = new Set<() => void>();

function readSeen(): ReadonlySet<string> {
	try {
		return new Set(
			(window.localStorage.getItem(KEY) ?? "").split(",").filter(Boolean)
		);
	} catch {
		return new Set();
	}
}

function read(): Marks {
	current ??= { seen: readSeen(), waiting: NONE.waiting };
	return current;
}

function emit(next: Marks) {
	current = next;
	for (const listener of listeners) {
		listener();
	}
}

// Another window of the site opened a screen: its mark goes here too.
function onStorage(event: StorageEvent) {
	if (event.key === KEY) {
		emit({ ...read(), seen: readSeen() });
	}
}

function subscribe(listener: () => void) {
	if (listeners.size === 0) {
		window.addEventListener("storage", onStorage);
	}
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
		if (listeners.size === 0) {
			window.removeEventListener("storage", onStorage);
		}
	};
}

export function useMarks(): Marks {
	return useSyncExternalStore(subscribe, read, () => NONE);
}

/** The screen is open: its "new" mark goes, here and in every window. */
export function markSeen(key: string) {
	const now = read();
	if (now.seen?.has(key)) {
		return;
	}
	const seen = new Set(now.seen);
	seen.add(key);
	try {
		window.localStorage.setItem(KEY, [...seen].join(","));
	} catch {
		// Private mode or full storage: the mark still goes for this visit.
	}
	emit({ ...now, seen });
}

/** What waits for the player now (tab-marks-watch.tsx). */
export function publishWaiting(keys: readonly string[]) {
	const now = read();
	if (
		keys.length === now.waiting.size &&
		keys.every((key) => now.waiting.has(key))
	) {
		return;
	}
	emit({ ...now, waiting: new Set(keys) });
}

/** True when the screen `key` was never opened, or `waiting` waits. */
export function marked(marks: Marks, key: string, waiting?: string): boolean {
	return (
		(waiting !== undefined && marks.waiting.has(waiting)) ||
		(marks.seen !== null && !marks.seen.has(key))
	);
}

/** A tab's key in the seen list. Play is home and never new. Each holiday
 * event is new once, by its name. */
export function tabMarkKey(entry: TabEntry): string | null {
	if (entry.id === "portal" || entry.id === "live") {
		return null;
	}
	return entry.id === "season" ? `tab:event:${entry.label}` : `tab:${entry.id}`;
}

/** What makes a tab ask for the player, past being new. */
const TAB_WAITING: Partial<Record<PortalTab, string>> = {
	inventory: "gifts",
	pass: "pass",
};

export function tabMarked(marks: Marks, entry: TabEntry): boolean {
	const key = tabMarkKey(entry);
	return key !== null && marked(marks, key, TAB_WAITING[entry.id]);
}
