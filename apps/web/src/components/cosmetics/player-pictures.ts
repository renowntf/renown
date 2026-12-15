"use client";

// Other mercs' public Steam pictures, from the looks answers
// (GET /api/renown/cosmetics/player/:steamId and /players): boards, run
// reports and merc pages show the merc's face instead of the class emblem.
// They come with the looks (player-looks.ts), so they cost no request.

import { useEffect, useMemo, useSyncExternalStore } from "react";

import { isRecord } from "@/lib/api-read";
import { Store } from "@/lib/shared-store";

/** The hosts Steam serves avatars from (next.config.ts images). */
const STEAM_PICTURE_HOSTS = new Set([
	"avatars.akamai.steamstatic.com",
	"avatars.cloudflare.steamstatic.com",
	"avatars.fastly.steamstatic.com",
	"avatars.steamstatic.com",
	"steamcdn-a.akamaihd.net",
]);

/** A Steam avatar address, or null for anything else. */
export function steamPicture(value: unknown): string | null {
	if (typeof value !== "string" || value.length > 512 || !URL.canParse(value)) {
		return null;
	}
	const url = new URL(value);
	return url.protocol === "https:" && STEAM_PICTURE_HOSTS.has(url.hostname)
		? url.toString()
		: null;
}

/** The pictures in a batch answer: `{ pictures: { [steamId]: url } }`. */
export function parsePictures(answer: unknown): Map<string, string> {
	const pictures = new Map<string, string>();
	const box = isRecord(answer) ? answer.pictures : null;
	if (isRecord(box)) {
		for (const [steamId, value] of Object.entries(box)) {
			const picture = steamPicture(value);
			if (picture) {
				pictures.set(steamId, picture);
			}
		}
	}
	return pictures;
}

/** Pictures kept in this browser, as the looks are (looks-storage.ts): a
 *  kept look is not asked for again for a while, so its picture must be. */
const PICTURES_KEY = "renown.steam-pictures.v1";
const PICTURES_KEEP_MAX = 300;

/** Replaced (never changed in place) on every update, so React sees it. */
const picturesStore = new Store<ReadonlyMap<string, string>>(new Map());
let picturesRestored = false;

/** Reads the pictures kept in this browser, once, after the page mounted. */
function restorePictures(): void {
	if (picturesRestored || typeof window === "undefined") {
		return;
	}
	picturesRestored = true;
	try {
		const kept = parsePictures({
			pictures: JSON.parse(window.localStorage.getItem(PICTURES_KEY) ?? "null"),
		});
		const next = new Map(kept);
		// A picture this page already has is newer than a kept one.
		for (const [steamId, picture] of picturesStore.get()) {
			next.set(steamId, picture);
		}
		if (kept.size > 0) {
			picturesStore.set(next);
		}
	} catch {
		// Storage off or full: the pictures come with the next looks answer.
	}
}

function keepPictures(pictures: ReadonlyMap<string, string>): void {
	try {
		const newest = [...pictures].slice(-PICTURES_KEEP_MAX);
		window.localStorage.setItem(
			PICTURES_KEY,
			JSON.stringify(Object.fromEntries(newest))
		);
	} catch {
		// Storage off or full: nothing kept, nothing lost on this page.
	}
}

/** Keeps the pictures of an answer; a merc without one keeps an older one. */
export function setPictures(pictures: ReadonlyMap<string, string>): void {
	if (pictures.size === 0) {
		return;
	}
	restorePictures();
	const next = new Map(picturesStore.get());
	let changed = false;
	for (const [steamId, picture] of pictures) {
		if (next.get(steamId) !== picture) {
			// Delete first, so the newest pictures are the ones kept.
			next.delete(steamId);
			next.set(steamId, picture);
			changed = true;
		}
	}
	if (changed) {
		picturesStore.set(next);
		keepPictures(next);
	}
}

/** The Steam pictures known for these mercs (asked for with their looks). */
export function usePlayerPictures(
	steamIds: readonly string[]
): ReadonlyMap<string, string> {
	useEffect(restorePictures, []);
	const pictures = useSyncExternalStore(
		picturesStore.subscribe,
		picturesStore.get,
		picturesStore.get
	);
	const key = [...new Set(steamIds.filter(Boolean))].sort().join(",");
	return useMemo(() => {
		const found = new Map<string, string>();
		for (const id of key ? key.split(",") : []) {
			const picture = pictures.get(id);
			if (picture) {
				found.set(id, picture);
			}
		}
		return found;
	}, [key, pictures]);
}

/** One merc's Steam picture, or null until (or unless) Steam has one. */
export function usePlayerPicture(steamId: string | null): string | null {
	useEffect(restorePictures, []);
	const pictures = useSyncExternalStore(
		picturesStore.subscribe,
		picturesStore.get,
		picturesStore.get
	);
	return steamId ? (pictures.get(steamId) ?? null) : null;
}
