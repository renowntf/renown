"use client";

// Where a merc put their taunts on the bar's eight slots, and their victory
// pose (taunts.ts).
//
// Every bar on screen (the lobby's and the shop's) shares the one
// arrangement. It is kept on the device, and for a signed-in merc by the API
// too: GET /api/renown/cosmetics/me answers with it (my-cosmetics.ts hands it
// over here), and each change is sent to PUT /api/renown/cosmetics/taunts. A
// merc whose bar the API does not have yet gives it the one on this device.

import { useSyncExternalStore } from "react";

import { askCosmetics } from "../cosmetics/cosmetics-request";
import {
	cleanTauntBar,
	EMPTY_TAUNT_BAR,
	type TauntBarSave,
} from "./taunt-bar-slots";

const STORE_KEY = "renown:taunt-bar";
const listeners = new Set<() => void>();
let save: TauntBarSave | null = null;
/** Whether the API answered for this merc: only then are changes sent. */
let signedIn = false;
/** Bumped by every change, so an older answer never undoes one. */
let version = 0;
let sending = false;
let unsent = false;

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

function keep(next: TauntBarSave): void {
	save = cleanTauntBar(next);
	version += 1;
	try {
		window.localStorage.setItem(STORE_KEY, JSON.stringify(save));
	} catch {
		// It still holds for this visit.
	}
	for (const listener of listeners) {
		listener();
	}
}

/** Sends the bar to the API, one request at a time; the last change wins. A
 * send that fails is made again with the next change or the next visit. */
async function send(): Promise<void> {
	unsent = true;
	if (sending) {
		return;
	}
	sending = true;
	try {
		while (unsent) {
			unsent = false;
			await askCosmetics("/taunts", { body: read(), method: "PUT" });
		}
	} finally {
		sending = false;
		version += 1;
	}
}

/** Keeps a new arrangement, here, on the device and by the API. */
export function saveTauntBar(next: TauntBarSave): void {
	keep(next);
	if (signedIn) {
		void send();
	}
}

/** Which arrangement this is, to hand to adoptTauntBar after an answer. */
export function tauntBarVersion(): number {
	return version;
}

/**
 * Takes over the bar the API answered with. `asked` is the version when the
 * question was sent: a bar changed since then stays, and so does one on its
 * way to the API.
 */
export function adoptTauntBar(answered: unknown, asked: number): void {
	signedIn = true;
	if (sending || asked !== version) {
		return;
	}
	if (answered) {
		const theirs = cleanTauntBar(answered);
		if (JSON.stringify(theirs) !== JSON.stringify(read())) {
			keep(theirs);
		}
		return;
	}
	const { off, slots, victory } = read();
	if (off.length > 0 || slots.length > 0 || victory) {
		void send();
	}
}

/** The merc's arrangement; the taunts' own order until the page has mounted. */
export function useTauntBar(): TauntBarSave {
	return useSyncExternalStore(subscribe, read, () => EMPTY_TAUNT_BAR);
}
