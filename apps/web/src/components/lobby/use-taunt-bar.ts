"use client";

// Where a merc put their taunts on the bar's eight slots (taunts.ts).
//
// Kept on the device until the API keeps a taunt loadout: when
// GET /api/renown/cosmetics/me answers with one, read it here and nothing
// else changes. Every bar on screen (the lobby's and the shop's) shares the
// one arrangement.

import { useSyncExternalStore } from "react";

import {
	cleanTauntBar,
	EMPTY_TAUNT_BAR,
	type TauntBarSave,
} from "./taunt-bar-slots";

const STORE_KEY = "renown:taunt-bar";
const listeners = new Set<() => void>();
let save: TauntBarSave | null = null;

function read(): TauntBarSave {
	if (save) {
		return save;
	}
	save = EMPTY_TAUNT_BAR;
	try {
		save = cleanTauntBar(
			JSON.parse(window.localStorage.getItem(STORE_KEY) ?? "null")
		);
	} catch {
		// No storage, or not ours: the taunts stand in their own order.
	}
	return save;
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** Keeps a new arrangement, here and on the device. */
export function saveTauntBar(next: TauntBarSave): void {
	save = cleanTauntBar(next);
	try {
		window.localStorage.setItem(STORE_KEY, JSON.stringify(save));
	} catch {
		// It still holds for this visit.
	}
	for (const listener of listeners) {
		listener();
	}
}

/** The merc's arrangement; the taunts' own order until the page has mounted. */
export function useTauntBar(): TauntBarSave {
	return useSyncExternalStore(subscribe, read, () => EMPTY_TAUNT_BAR);
}
