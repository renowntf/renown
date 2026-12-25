"use client";

// The game's "!" marks, the way every game's menu shows what is new and what
// waits for you, from the tab down to the thing itself. Three kinds feed one
// mark:
// - New screen: a screen that came to the site since the player's first
//   visit (a tab, an Items page, a holiday event) and that they have not
//   opened. Kept on this device: the screens there on the first visit are
//   not news (useSettledScreens), so a newcomer sees no marks at all.
// - New thing: an item, a medal, a contract, a store entry that came since
//   the player last looked (new-marks-state.ts). Each source tells what it
//   holds (publishScope); the thing wears a small "!" until the player
//   opens, taps, focuses or rests the pointer on it (new-marks-touch.ts),
//   and every screen, section and tab on the way to it wears one too. Kept
//   per player on this device.
// - Waiting: something on a screen asks for the player (pass rewards to
//   claim, a birthday crate or a friend's cake). Published by
//   tab-marks-watch.tsx while it is true, whether or not the screen was seen.
// The server and the first browser pass show no marks, so the page hydrates
// the same; they appear right after.

import { useEffect, useSyncExternalStore } from "react";

import {
	EMPTY_NEW,
	type NewState,
	newAmong,
	parseNewState,
	publishScope as publishInto,
	scopesHoldNew,
	seeThings,
} from "./new-marks-state";
import type { PortalTab, TabEntry } from "./tabs";

const KEY = "renown.seen";
/** In the seen list once the first visit's screens have been put in it. */
export const SETTLED = "settled";
/** The Items pages, by their key in the seen list. */
const ITEM_SCREENS = [
	"items:backpack",
	"items:book",
	"items:gifts",
	"items:trade",
];
const NEW_KEY = "renown.new:";

export interface Marks {
	/** New things the player has not looked at yet. */
	fresh: ReadonlySet<string>;
	/** What each source of things held when it last told, by scope. */
	known: Readonly<Record<string, ReadonlySet<string>>>;
	/** The screens opened on this device; null until the browser reads it. */
	seen: ReadonlySet<string> | null;
	/** What waits for the player: "pass", "gifts". */
	waiting: ReadonlySet<string>;
}

const NONE: Marks = {
	fresh: new Set(),
	known: {},
	seen: null,
	waiting: new Set(),
};

let current: Marks | null = null;
/** The signed-in player whose new things are kept; null signed out. */
let owner: string | null = null;
let things: NewState = EMPTY_NEW;
/** What screens told before the player was known (their effects can run
 * before the portal's): told again once the player is. */
const pending = new Map<string, readonly string[]>();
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

function readThings(player: string | null): NewState {
	if (player === null) {
		return EMPTY_NEW;
	}
	try {
		return parseNewState(window.localStorage.getItem(NEW_KEY + player));
	} catch {
		return EMPTY_NEW;
	}
}

function thingMarks(state: NewState): Pick<Marks, "fresh" | "known"> {
	const known: Record<string, ReadonlySet<string>> = {};
	for (const [scope, list] of Object.entries(state.known)) {
		known[scope] = new Set(list);
	}
	return { fresh: new Set(state.fresh), known };
}

function read(): Marks {
	current ??= {
		...thingMarks(things),
		seen: readSeen(),
		waiting: NONE.waiting,
	};
	return current;
}

function emit(next: Marks) {
	current = next;
	for (const listener of listeners) {
		listener();
	}
}

function setThings(next: NewState, force = false) {
	if (next === things && !force) {
		return;
	}
	things = next;
	if (owner !== null) {
		try {
			window.localStorage.setItem(NEW_KEY + owner, JSON.stringify(next));
		} catch {
			// Private mode or full storage: the marks still work for this visit.
		}
	}
	emit({ ...read(), ...thingMarks(next) });
}

// Another window of the site opened a screen or looked at a thing: its mark
// goes here too.
function onStorage(event: StorageEvent) {
	if (event.key === KEY) {
		emit({ ...read(), seen: readSeen() });
	} else if (owner !== null && event.key === NEW_KEY + owner) {
		things = readThings(owner);
		emit({ ...read(), ...thingMarks(things) });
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
	addSeen([key]);
}

function addSeen(keys: readonly string[]) {
	const now = read();
	if (keys.every((key) => now.seen?.has(key))) {
		return;
	}
	const seen = new Set([...(now.seen ?? []), ...keys]);
	try {
		window.localStorage.setItem(KEY, [...seen].join(","));
	} catch {
		// Private mode or full storage: the mark still goes for this visit.
	}
	emit({ ...now, seen });
}

/** On the first visit, puts every screen there is in the seen list: only one
 * that comes later is new. */
export function useSettledScreens(tabs: readonly TabEntry[]) {
	const keys = tabs.flatMap((entry) => tabMarkKey(entry) ?? []).join("\n");
	useEffect(() => {
		if (!read().seen?.has(SETTLED)) {
			addSeen([SETTLED, ...ITEM_SCREENS, ...keys.split("\n")]);
		}
	}, [keys]);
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

/** Whose new things are kept: the signed-in player, or null. Each player on
 * a shared device has their own. */
export function setMarksOwner(player: string | null) {
	if (player === owner) {
		return;
	}
	owner = player;
	let next = readThings(player);
	if (player !== null) {
		for (const [scope, ids] of pending) {
			next = publishInto(next, scope, ids);
		}
	}
	pending.clear();
	setThings(next, true);
}

/** A source of things tells what it holds now, from the API's answer only
 * (never a preview or a guess). Nothing is kept for a visitor. */
export function publishScope(scope: string, ids: readonly string[]) {
	if (owner === null) {
		pending.set(scope, ids);
		return;
	}
	setThings(publishInto(things, scope, ids));
}

/** Tells `scope` holds `ids` while `ids` is not null (null: not known yet,
 * such as while the API has not answered). */
export function usePublishScope(scope: string, ids: readonly string[] | null) {
	const list = ids === null ? null : ids.join("\n");
	useEffect(() => {
		if (list !== null) {
			publishScope(scope, list === "" ? [] : list.split("\n"));
		}
	}, [scope, list]);
}

/** The player looked at these things: their marks go, in every window. */
export function markThingsSeen(ids: readonly string[]) {
	setThings(seeThings(things, ids));
}

/** True when the thing `id` is new to the player. */
export function isNew(marks: Marks, id: string): boolean {
	return marks.fresh.has(id);
}

/** The new things among `ids`. */
export function newOf(marks: Marks, ids: Iterable<string>): string[] {
	return newAmong(marks.fresh, ids);
}

/** True when any of `ids` is new. */
export function anyNew(marks: Marks, ids: Iterable<string>): boolean {
	if (marks.fresh.size === 0) {
		return false;
	}
	for (const id of ids) {
		if (marks.fresh.has(id)) {
			return true;
		}
	}
	return false;
}

/** True when a source in `scopes` holds something new. */
export function scopesNew(marks: Marks, scopes: readonly string[]): boolean {
	return scopesHoldNew(marks.fresh, marks.known, scopes);
}

/** True when the screen `key` came since the player's first visit and was
 * never opened, or when `waiting` waits. */
export function marked(marks: Marks, key: string, waiting?: string): boolean {
	return (
		(waiting !== undefined && marks.waiting.has(waiting)) ||
		(marks.seen !== null && marks.seen.has(SETTLED) && !marks.seen.has(key))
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

/** The sources of things each tab shows (marks-sources.tsx and the screens
 * that publish their own). */
export const BOOK_SCOPES = [
	"book:medals",
	"book:spells",
	"book:tokens",
	"book:stamps",
	"book:pass-stamps",
	"book:robots",
	"book:cosmetics",
] as const;
export const BACKPACK_SCOPES = ["backpack", "heads"] as const;
export const CONTRACT_SCOPES = ["orders", "season-contracts"] as const;

const TAB_SCOPES: Partial<Record<PortalTab, readonly string[]>> = {
	contracts: CONTRACT_SCOPES,
	inventory: [...BACKPACK_SCOPES, ...BOOK_SCOPES],
	loadout: ["cosmetics"],
	shop: ["store"],
};

/** True when the tab holds something new inside: its mark stays while the
 * tab is open, until the player has looked at each new thing. */
export function tabHoldsNew(marks: Marks, id: PortalTab): boolean {
	const scopes = TAB_SCOPES[id];
	return scopes !== undefined && scopesNew(marks, scopes);
}

export function tabMarked(marks: Marks, entry: TabEntry): boolean {
	const key = tabMarkKey(entry);
	return (
		key !== null &&
		(marked(marks, key, TAB_WAITING[entry.id]) || tabHoldsNew(marks, entry.id))
	);
}
