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

export function savePortal(
	player: SavedPlayer | null,
	snapshot: PortalSnapshot
): void {
	const store = storage();
	if (!store) {
		return;
	}
	const saved: SavedPortal = { player, savedAt: Date.now(), snapshot };
	try {
		store.setItem(keyOf(player?.id ?? null), JSON.stringify(saved));
		if (player) {
			store.setItem(LAST_PLAYER, player.id);
		}
	} catch {
		// Storage is full or off. The portal works without it.
	}
}

/** Deletes everything saved for a player, as on sign out. */
export function forgetPlayer(playerId: string): void {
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
