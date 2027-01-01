"use client";

// Offline support for the portal. The service worker (public/sw/) keeps the
// pages, code, art and sounds on the device. This file keeps the last data
// the portal loaded, so a visit without a network shows the board as it was,
// marked with the time it was saved.
//
// Saved data is kept per player: a signed-in player's record is never shown
// to anyone else, and signing out deletes it.

import type { PortalSnapshot } from "@renown/game-data";
import { useSyncExternalStore } from "react";

import { LAST_PLAYER_KEY } from "@/lib/merc-mark";
import { zoneClock } from "@/lib/time-zone/format";

// v2: copies saved before contract progress became the merc's own may hold
// sample counts, so they are no longer read.
const PREFIX = "renown:offline:v2:";
/** The id of the player who was signed in last, for a visit without a network
 *  and for the first paint of the next one (merc-mark.ts). */
const LAST_PLAYER = LAST_PLAYER_KEY;
const GUEST = "guest";
/** Saved data older than this is not shown: the season has moved on. */
const MAX_AGE_MS = 30 * 86_400_000;

export type SavedPlayer = { id: string; image: string | null; name: string };

/** The signed-in player, as the site shows and saves them. */
export function playerOf(
	user: { id: string; image?: string | null; name: string } | null | undefined
): SavedPlayer | null {
	return user
		? { id: user.id, image: user.image ?? null, name: user.name }
		: null;
}

export type SavedPortal = {
	player: SavedPlayer | null;
	savedAt: number;
	snapshot: PortalSnapshot;
};

function subscribe(onChange: () => void): () => void {
	window.addEventListener("online", onChange);
	window.addEventListener("offline", onChange);
	return () => {
		window.removeEventListener("online", onChange);
		window.removeEventListener("offline", onChange);
	};
}

/** Whether the browser has a network. The server render assumes it does. */
export function useOnline(): boolean {
	return useSyncExternalStore(
		subscribe,
		() => navigator.onLine,
		() => true
	);
}

function storage(): Storage | null {
	try {
		return window.localStorage;
	} catch {
		// Storage can be off, as in some private windows.
		return null;
	}
}

function keyOf(playerId: string | null): string {
	return `${PREFIX}${playerId ?? GUEST}`;
}

/**
 * The saved portal of a player, or of a signed-out visitor for `null`. Data of
 * another shape (an older version of the site) is ignored.
 */
export function loadSavedPortal(playerId: string | null): SavedPortal | null {
	const raw = storage()?.getItem(keyOf(playerId));
	if (!raw) {
		return null;
	}
	try {
		const saved = JSON.parse(raw) as Partial<SavedPortal>;
		if (
			typeof saved.savedAt !== "number" ||
			Date.now() - saved.savedAt > MAX_AGE_MS ||
			!saved.snapshot?.progression ||
			!Array.isArray(saved.snapshot.activity)
		) {
			return null;
		}
		return {
			player: saved.player ?? null,
			savedAt: saved.savedAt,
			snapshot: saved.snapshot,
		};
	} catch {
		return null;
	}
}

/** The saved portal of the player who was signed in last, if any. */
export function loadLastPlayerPortal(): SavedPortal | null {
	const id = storage()?.getItem(LAST_PLAYER);
	return id ? loadSavedPortal(id) : null;
}

/** Keeps a player's portal on the device, without the live servers: they
 * would be gone by the next visit. */
export function savePortal(
	player: SavedPlayer | null,
	snapshot: PortalSnapshot
): void {
	const store = storage();
	if (!store) {
		return;
	}
	const saved: SavedPortal = {
		player,
		savedAt: Date.now(),
		snapshot: { ...snapshot, activity: [] },
	};
	try {
		store.setItem(keyOf(player?.id ?? null), JSON.stringify(saved));
		if (player) {
			store.setItem(LAST_PLAYER, player.id);
		}
	} catch {
		// Storage is full or off. The portal works without it.
	}
}

/** What one load brings comes in this long after its first answer. */
const SETTLE_MS = 1000;
/** The longest a save then waits for an idle moment. */
const IDLE_MS = 2000;

interface PortalCopy {
	player: SavedPlayer | null;
	snapshot: PortalSnapshot;
}

/** The copy that was last handed in, waiting or written. */
let lastCopy: PortalCopy | null = null;
/** Calls off the save that waits; null when none does. */
let callOff: (() => void) | null = null;

/** Runs this once, in an idle moment after things settled. */
function whenSettled(run: () => void): () => void {
	let idle: number | undefined;
	const timer = window.setTimeout(() => {
		// Safari has no idle callback.
		if (typeof window.requestIdleCallback === "function") {
			idle = window.requestIdleCallback(run, { timeout: IDLE_MS });
		} else {
			run();
		}
	}, SETTLE_MS);
	return () => {
		window.clearTimeout(timer);
		if (idle !== undefined) {
			window.cancelIdleCallback(idle);
		}
	};
}

/** Whether two copies read the same once saved, which leaves the servers
 * out. An answer of the API is new objects, so nothing is looked into. */
function sameCopy(a: PortalCopy, b: PortalCopy): boolean {
	const fields = Object.keys({
		...a.snapshot,
		...b.snapshot,
	}) as (keyof PortalSnapshot)[];
	return (
		a.player?.id === b.player?.id &&
		a.player?.name === b.player?.name &&
		a.player?.image === b.player?.image &&
		fields.every(
			(field) => field === "activity" || a.snapshot[field] === b.snapshot[field]
		)
	);
}

/** Writes the copy that waits, if one does. */
export function flushPortal(): void {
	if (!(callOff && lastCopy)) {
		return;
	}
	callOff();
	callOff = null;
	savePortal(lastCopy.player, lastCopy.snapshot);
}

/**
 * Saves a player's portal once, in an idle moment: a load changes it a few
 * times in a row, and to write all of it each time holds the page (#322).
 * Nothing is written when only the server list changed.
 */
export function savePortalLater(
	player: SavedPlayer | null,
	snapshot: PortalSnapshot
): void {
	const copy = { player, snapshot };
	if (lastCopy && sameCopy(lastCopy, copy)) {
		return;
	}
	// Another player's copy is theirs: written before this one waits.
	if (lastCopy?.player?.id !== player?.id) {
		flushPortal();
	}
	lastCopy = copy;
	callOff ??= whenSettled(flushPortal);
	// A hidden page may be closed without another word.
	if (document.visibilityState === "hidden") {
		flushPortal();
	}
}

/** Writes what waits when the page is hidden or left. Returns how to stop,
 * which writes it too. */
export function flushPortalOnHide(): () => void {
	const onVisibility = () => {
		if (document.visibilityState === "hidden") {
			flushPortal();
		}
	};
	window.addEventListener("pagehide", flushPortal);
	document.addEventListener("visibilitychange", onVisibility);
	return () => {
		window.removeEventListener("pagehide", flushPortal);
		document.removeEventListener("visibilitychange", onVisibility);
		flushPortal();
	};
}

/** Deletes everything saved for a player, as on sign out. A copy of theirs
 * that still waits is never written. */
export function forgetPlayer(playerId: string): void {
	if (lastCopy?.player?.id === playerId) {
		callOff?.();
		callOff = null;
	}
	const store = storage();
	if (!store) {
		return;
	}
	store.removeItem(keyOf(playerId));
	if (store.getItem(LAST_PLAYER) === playerId) {
		store.removeItem(LAST_PLAYER);
	}
}

/** "14:02" today, "27 Nov 14:02" before. */
export function formatSavedAt(savedAt: number, zone: string): string {
	return zoneClock(savedAt, Date.now(), zone);
}
