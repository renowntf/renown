"use client";

// Where a merc put their taunts on the bar's eight slots, and their victory
// pose (taunts.ts).
//
// Every bar on screen (the lobby's and the shop's) shares the one
// arrangement. It is kept on the device, for the merc who made it, and for a
// signed-in merc by the API too: GET /api/renown/cosmetics/me answers with it
// (my-cosmetics.ts hands it over here), and each change is sent to PUT
// /api/renown/cosmetics/taunts. A merc whose bar the API does not have yet
// gives it the one on this device, unless another merc made that.

import { useSyncExternalStore } from "react";

import { isRecord } from "@/lib/api-read";

import { askCosmetics } from "../cosmetics/cosmetics-request";
import {
	cleanTauntBar,
	EMPTY_TAUNT_BAR,
	type TauntBarSave,
} from "./taunt-bar-slots";

const STORE_KEY = "renown:taunt-bar";

/** A bar as this device keeps it. */
export interface KeptTauntBar {
	bar: TauntBarSave;
	/** The Steam ID of the merc who made it; null when nobody was signed in. */
	owner: string | null;
	/** The API does not have this change yet. */
	unsent: boolean;
}

const NO_BAR: KeptTauntBar = {
	bar: EMPTY_TAUNT_BAR,
	owner: null,
	unsent: false,
};

const listeners = new Set<() => void>();
let kept: KeptTauntBar | null = null;
/** The merc the API answered for: only then are changes sent. */
let merc: { id: string | null } | null = null;
/** Bumped by every change, so an older answer never undoes one. */
let version = 0;
/** The bar on its way to the API: true once the API has the last change. */
let sending: Promise<boolean> | null = null;
/** Bumped when a session ends: nothing of it is sent for the next merc. */
let session = 0;
/** The bar kept here is that of a merc who signed out on this page. It stays on
 * the device for them, out of sight until somebody signs in. */
let away = false;

/** A stored bar. One from before bars had an owner is nobody's. */
export function parseKeptBar(raw: string | null): KeptTauntBar {
	try {
		const value: unknown = JSON.parse(raw ?? "null");
		return isRecord(value)
			? {
					bar: cleanTauntBar(value),
					owner: typeof value.owner === "string" ? value.owner : null,
					unsent: value.unsent === true,
				}
			: NO_BAR;
	} catch {
		return NO_BAR;
	}
}

function tell(): void {
	for (const listener of listeners) {
		listener();
	}
}

function show(next: KeptTauntBar): void {
	kept = next;
	version += 1;
	tell();
}

function read(): KeptTauntBar {
	if (kept) {
		return kept;
	}
	kept = NO_BAR;
	try {
		kept = parseKeptBar(window.localStorage.getItem(STORE_KEY));
		window.addEventListener("storage", (event) => {
			// Another tab changed the bar, and sends it.
			if (event.key === STORE_KEY) {
				show(parseKeptBar(event.newValue));
			}
		});
	} catch {
		// No storage: the taunts stand in their own order.
	}
	return kept;
}

/** The arrangement on show now. */
export const tauntBarNow = () => (away ? EMPTY_TAUNT_BAR : read().bar);

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function store(next: KeptTauntBar): void {
	const { bar, owner, unsent } = next;
	try {
		window.localStorage.setItem(
			STORE_KEY,
			JSON.stringify({ ...bar, owner, unsent })
		);
	} catch {
		// It still holds for this visit.
	}
}

function keep(next: KeptTauntBar): void {
	show(next);
	store(next);
}

async function sendAll(asked: number): Promise<boolean> {
	while (read().unsent) {
		if (asked !== session) {
			return false;
		}
		const sent = read();
		const reply = await askCosmetics("/taunts", {
			body: sent.bar,
			method: "PUT",
		});
		// A change made meanwhile goes next, whatever became of this one.
		if (read() === sent) {
			if (!reply?.ok) {
				return false;
			}
			kept = { ...sent, unsent: false };
			store(kept);
		}
	}
	return true;
}

/** Sends the bar to the API, one request at a time; the last change wins. A
 * send that fails is made again with the next change or the next visit. */
function send(): Promise<boolean> {
	const asked = session;
	sending ??= sendAll(asked).finally(() => {
		if (asked === session) {
			sending = null;
			version += 1;
		}
	});
	return sending;
}

/** Keeps a new arrangement, here, on the device and by the API. False when
 * the API did not take it: this device sends it again later. */
export function saveTauntBar(next: TauntBarSave): Promise<boolean> {
	const keptOwner = away ? null : read().owner;
	away = false;
	keep({
		bar: cleanTauntBar(next),
		owner: merc ? merc.id : keptOwner,
		unsent: true,
	});
	return merc ? send() : Promise.resolve(true);
}

/** The merc signed out: their bar is no longer shown or sent from this page. */
export function forgetTauntBar(): void {
	session += 1;
	merc = null;
	sending = null;
	version += 1;
	away = true;
	tell();
}

/** Which arrangement this is, to hand to adoptTauntBar after an answer. */
export function tauntBarVersion(): number {
	return version;
}

/**
 * Takes over the bar the API answered with, for the merc it answered for.
 * `asked` is the version when the question was sent: a bar changed since then
 * stays, and so does one the API never got.
 */
export function adoptTauntBar(
	answered: unknown,
	asked: number,
	owner: string | null
): void {
	merc = { id: owner };
	if (away) {
		away = false;
		tell();
	}
	if (sending) {
		return;
	}
	const { bar, owner: maker, unsent } = read();
	const mine = maker === null || maker === owner;
	const changedSince = asked !== version;
	if (mine && unsent && (changedSince || maker === owner)) {
		keep({ bar, owner, unsent });
		void send();
		return;
	}
	if (changedSince && mine) {
		return;
	}
	if (answered) {
		const theirs = cleanTauntBar(answered);
		const same = JSON.stringify(theirs) === JSON.stringify(bar);
		if (!same || maker !== owner || unsent) {
			keep({ bar: same ? bar : theirs, owner, unsent: false });
		}
		return;
	}
	if (!mine) {
		keep({ ...NO_BAR, owner });
	} else if (bar.off.length > 0 || bar.slots.length > 0 || bar.victory) {
		keep({ bar, owner, unsent: true });
		void send();
	}
}

/** The merc's arrangement; the taunts' own order until the page has mounted. */
export function useTauntBar(): TauntBarSave {
	return useSyncExternalStore(subscribe, tauntBarNow, () => EMPTY_TAUNT_BAR);
}
