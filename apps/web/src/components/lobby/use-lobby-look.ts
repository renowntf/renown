"use client";

// The background a merc has equipped in the "lobby" and "loading" slots.
//
// Until the catalog's equip path carries these two slots, the choice is kept
// on the device. The standard issue can always be kept, and a map's
// background once the merc has cleared enough different missions on that map
// (canKeepArt); the rest is shown locked on the Loadout's Lobby backgrounds
// shelf (lobby-looks.tsx). When the
// API answers with an equipped look for these slots, read it here and nothing
// else changes.

import { useSyncExternalStore } from "react";

import {
	type ArtSlot,
	type BackgroundArt,
	canKeepArt,
	DEFAULT_ART,
	findArt,
	type MapClears,
} from "./lobby-art";

const STORE_KEY = "renown:lobby-look";
const SLOTS = ["lobby", "loading"] as const;
const NO_CLEARS: MapClears = new Map();
const listeners = new Set<() => void>();
/** What is tried on over what is equipped, for a preview. */
let tryOn: Partial<Record<ArtSlot, string>> = {};
let saved: Partial<Record<ArtSlot, string>> | null = null;
/**
 * The merc's different cleared missions per map, from the portal. Null until
 * the portal answered: a saved map background was checked when it was
 * equipped, so it shows until then rather than flashing the standard issue.
 */
let mapClears: MapClears | null = null;
let look: Readonly<Record<ArtSlot, string>> = DEFAULT_ART;

/** True when a saved key may show: always for a map's background before the
 * clears are known. */
function mayShow(art: BackgroundArt): boolean {
	if (mapClears === null && art.source === "map") {
		return true;
	}
	return canKeepArt(art, mapClears ?? NO_CLEARS);
}

function readSaved(): Partial<Record<ArtSlot, string>> {
	if (saved) {
		return saved;
	}
	saved = {};
	try {
		const parsed: unknown = JSON.parse(
			window.localStorage.getItem(STORE_KEY) ?? "{}"
		);
		if (typeof parsed === "object" && parsed !== null) {
			for (const slot of SLOTS) {
				const key = (parsed as Record<string, unknown>)[slot];
				if (typeof key === "string") {
					saved[slot] = findArt(slot, key).key;
				}
			}
		}
	} catch {
		// No storage, or not ours: the standard issue shows.
	}
	return saved;
}

/** The equipped key of a slot, or the standard issue when it may not show. */
function keptKey(slot: ArtSlot): string {
	const key = readSaved()[slot];
	return key && mayShow(findArt(slot, key)) ? key : DEFAULT_ART[slot];
}

function compute(): Readonly<Record<ArtSlot, string>> {
	return {
		loading: tryOn.loading ?? keptKey("loading"),
		lobby: tryOn.lobby ?? keptKey("lobby"),
	};
}

function publish() {
	look = compute();
	for (const listener of listeners) {
		listener();
	}
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

function snapshot() {
	if (saved === null) {
		look = compute();
	}
	return look;
}

/** The art on show in each slot: what is tried on, else what is equipped. */
export function useLobbyLook(): Readonly<Record<ArtSlot, string>> {
	return useSyncExternalStore(subscribe, snapshot, () => DEFAULT_ART);
}

/** The merc's different cleared missions per map, as the store knows them. */
export function useMapClears(): MapClears {
	return useSyncExternalStore(
		subscribe,
		() => mapClears ?? NO_CLEARS,
		() => NO_CLEARS
	);
}

/**
 * Tells the store how many different missions the merc has cleared on each
 * map. A map background equipped without enough clears goes back to the
 * standard issue.
 */
export function setMapClears(clears: MapClears) {
	const known = mapClears;
	const same =
		known !== null &&
		known.size === clears.size &&
		[...clears].every(([map, count]) => known.get(map) === count);
	if (same) {
		return;
	}
	mapClears = clears;
	publish();
}

/** Shows an art in its slot without keeping it; null puts the equipped one
 * back. */
export function tryOnArt(slot: ArtSlot, key: string | null) {
	tryOn = { ...tryOn, [slot]: key ?? undefined };
	publish();
}

/** Keeps an art equipped. Answers false for art this merc cannot keep. */
export function equipArt(art: BackgroundArt): boolean {
	if (!canKeepArt(art, mapClears ?? NO_CLEARS)) {
		return false;
	}
	saved = { ...readSaved(), [art.slot]: art.key };
	tryOn = { ...tryOn, [art.slot]: undefined };
	try {
		window.localStorage.setItem(STORE_KEY, JSON.stringify(saved));
	} catch {
		// Kept for this visit only.
	}
	publish();
	return true;
}

/**
 * What is equipped in a slot, whatever is being tried on. A hook, so a
 * screen re-renders when an equip or new clears change it (a plain read is
 * cached by the React compiler and goes stale).
 */
export function useEquippedArt(slot: ArtSlot): string {
	return useSyncExternalStore(
		subscribe,
		() => keptKey(slot),
		() => DEFAULT_ART[slot]
	);
}
