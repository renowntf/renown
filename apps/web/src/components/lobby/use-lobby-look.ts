"use client";

// The background a merc has equipped in the "lobby" and "loading" slots.
//
// The choice is kept on the merc's account, like every equipped cosmetic, and
// use-account-look.ts tells it to this store. The device keeps a copy, so the
// next visit draws it before the account has answered. Without an account (a
// visitor, or an account with no Steam) the device alone keeps it. The
// standard issue can always be kept, a map's background once the merc has
// cleared enough different missions on that map, and catalog art once it is
// bought (canKeepArt).

import { useSyncExternalStore } from "react";

import {
	type AccountLook,
	ART_SLOTS,
	type ArtChoice,
	meetAccount,
} from "./account-look";
import {
	type ArtSlot,
	type BackgroundArt,
	canKeepArt,
	DEFAULT_ART,
	findArt,
	type MapClears,
} from "./lobby-art";

const STORE_KEY = "renown:lobby-look";
/** Beside the keys in storage: the choice is a copy of the account's. */
const COPIED = "account";
const NO_CLEARS: MapClears = new Map();
const NO_OWNED: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
/** What is tried on over what is equipped, for a preview. */
let tryOn: ArtChoice = {};
let saved: ArtChoice | null = null;
let copied = false;
/**
 * The merc's different cleared missions per map, from the portal. Null until
 * the portal answered: a saved map background was checked when it was
 * equipped, so it shows until then rather than flashing the standard issue.
 */
let mapClears: MapClears | null = null;
/** What the account says, or null for a merc with none. Undefined until it is
 * known: a saved background that was bought shows until then. */
let account: AccountLook | null | undefined;
let look: Readonly<Record<ArtSlot, string>> = DEFAULT_ART;

/** True when a saved key may show: always for what the account has equipped
 * (the API checked it), and for what cannot be checked yet. */
function mayShow(art: BackgroundArt): boolean {
	if (
		(mapClears === null && art.source === "map") ||
		(account === undefined && art.source === "catalog") ||
		account?.equipped[art.slot] === art.key
	) {
		return true;
	}
	return canKeepArt(art, mapClears ?? NO_CLEARS, account?.owned ?? NO_OWNED);
}

function readSaved(): ArtChoice {
	if (saved) {
		return saved;
	}
	saved = {};
	try {
		const parsed: unknown = JSON.parse(
			window.localStorage.getItem(STORE_KEY) ?? "{}"
		);
		if (typeof parsed === "object" && parsed !== null) {
			const box = parsed as Record<string, unknown>;
			for (const slot of ART_SLOTS) {
				const key = box[slot];
				if (typeof key === "string") {
					saved[slot] = findArt(slot, key).key;
				}
			}
			copied = box[COPIED] === true;
		}
	} catch {
		// No storage, or not ours: the standard issue shows.
	}
	return saved;
}

function writeSaved(next: ArtChoice, isCopy: boolean) {
	saved = next;
	copied = isCopy;
	try {
		window.localStorage.setItem(
			STORE_KEY,
			JSON.stringify(isCopy ? { ...next, [COPIED]: true } : next)
		);
	} catch {
		// Kept for this visit only.
	}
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

/**
 * Tells the store what the merc's account says, or null for a merc with no
 * account to keep it on. Answers the choices of this device that now belong
 * on the account (meetAccount), for the caller to equip there.
 */
export function setAccountLook(next: AccountLook | null): ArtChoice {
	account = next;
	let move: ArtChoice = {};
	if (next) {
		const device = readSaved();
		const met = meetAccount({
			account: next,
			clears: mapClears,
			copied,
			device,
		});
		move = met.move;
		writeSaved(met.look, true);
	}
	publish();
	return move;
}

/** Keeps an art equipped on this device, for a merc with no account to keep
 * it on. Answers false for art this merc cannot keep. */
export function equipArt(art: BackgroundArt): boolean {
	if (!canKeepArt(art, mapClears ?? NO_CLEARS, account?.owned ?? NO_OWNED)) {
		return false;
	}
	tryOn = { ...tryOn, [art.slot]: undefined };
	writeSaved({ ...readSaved(), [art.slot]: art.key }, false);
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
