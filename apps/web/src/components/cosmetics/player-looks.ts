"use client";

// Other mercs' looks, for profiles, the party bar, run reports and boards:
// kept once per page (and in this browser, looks-storage.ts), asked for in
// one batch a moment after the cards mount, and one by one from an API
// without the batch endpoint.

import { useEffect, useMemo, useSyncExternalStore } from "react";

import { isRecord } from "@/lib/api-read";
import { Store } from "@/lib/shared-store";

import { type Answer, ERROR, LOADING, MISSING } from "./cosmetics-answer";
import { askCosmetics } from "./cosmetics-request";
import { keepLooks, type LookEntry, withKeptLooks } from "./looks-storage";
import { parseLoadoutAnswer, parseLooks } from "./parse-cosmetics";
import { parsePictures, setPictures, steamPicture } from "./player-pictures";
import type { CosmeticLoadout } from "./types";

/** How long another merc's look is trusted before it is asked for again. */
const LOOK_TTL_MS = 5 * 60_000;
/** Ids per batch request. */
const BATCH_SIZE = 100;
/** Without the batch endpoint, at most this many single requests per page. */
const SINGLE_FALLBACK_LIMIT = 60;
const SINGLE_FALLBACK_PARALLEL = 4;

/** Replaced (never changed in place) on every update, so React sees it. */
const looksStore = new Store<ReadonlyMap<string, LookEntry>>(new Map());
const lookInFlight = new Set<string>();
const lookQueue = new Set<string>();
let lookTimer: ReturnType<typeof setTimeout> | null = null;
/** Unknown until the first batch answer; false once the API answers 404. */
let batchSupported: boolean | null = null;
let singleFallbacksUsed = 0;

let looksRestored = false;

/** Reads the looks kept in this browser, once, after the page has mounted. */
function restoreLooks(): void {
	if (looksRestored || typeof window === "undefined") {
		return;
	}
	looksRestored = true;
	const next = withKeptLooks(looksStore.get());
	if (next) {
		looksStore.set(next);
	}
}

/** Sets the looks of these mercs, and keeps them in this browser. */
export function setLooks(
	entries: Iterable<[string, Answer<CosmeticLoadout>]>
): void {
	const next = new Map(looksStore.get());
	const at = Date.now();
	for (const [steamId, answer] of entries) {
		lookInFlight.delete(steamId);
		// A failed ask never wipes a look we already have; it is asked again.
		if (answer.status === "error" && next.get(steamId)?.status === "ready") {
			continue;
		}
		next.set(steamId, { ...answer, at });
	}
	looksStore.set(next);
	keepLooks(next);
}

function needsLook(steamId: string): boolean {
	if (!steamId || lookInFlight.has(steamId)) {
		return false;
	}
	const entry = looksStore.get().get(steamId);
	return (
		!entry || entry.status === "error" || Date.now() - entry.at > LOOK_TTL_MS
	);
}

async function askOne(steamId: string): Promise<void> {
	lookInFlight.add(steamId);
	const reply = await askCosmetics(`/player/${encodeURIComponent(steamId)}`);
	if (reply?.status === 404) {
		setLooks([[steamId, MISSING]]);
		return;
	}
	const picture =
		reply?.ok && isRecord(reply.answer)
			? steamPicture(reply.answer.picture)
			: null;
	if (picture) {
		setPictures(new Map([[steamId, picture]]));
	}
	const loadout = reply?.ok ? parseLoadoutAnswer(reply.answer) : null;
	setLooks([[steamId, loadout ? { data: loadout, status: "ready" } : ERROR]]);
}

async function askSingles(steamIds: string[]): Promise<void> {
	const room = Math.max(0, SINGLE_FALLBACK_LIMIT - singleFallbacksUsed);
	const asked = steamIds.slice(0, room);
	singleFallbacksUsed += asked.length;
	// The rest stay without a look: plain Steam pictures, no error.
	setLooks(steamIds.slice(room).map((id) => [id, MISSING]));
	const queue = [...asked];
	const worker = async () => {
		for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
			await askOne(id);
		}
	};
	await Promise.all(
		Array.from({ length: SINGLE_FALLBACK_PARALLEL }, () => worker())
	);
}

async function askBatch(steamIds: string[]): Promise<void> {
	if (batchSupported === false) {
		await askSingles(steamIds);
		return;
	}
	const reply = await askCosmetics(
		`/players?ids=${steamIds.map(encodeURIComponent).join(",")}`
	);
	if (reply?.status === 404 || reply?.status === 405) {
		batchSupported = false;
		await askSingles(steamIds);
		return;
	}
	if (!reply?.ok) {
		setLooks(steamIds.map((id) => [id, ERROR]));
		return;
	}
	batchSupported = true;
	setPictures(parsePictures(reply.answer));
	const looks = parseLooks(reply.answer);
	setLooks(
		steamIds.map((id) => {
			const loadout = looks.get(id);
			return [id, loadout ? { data: loadout, status: "ready" } : MISSING];
		})
	);
}

function flushLooks(): void {
	lookTimer = null;
	const ids = [...lookQueue];
	lookQueue.clear();
	for (let start = 0; start < ids.length; start += BATCH_SIZE) {
		askBatch(ids.slice(start, start + BATCH_SIZE)).catch(() => {
			for (const id of ids) {
				lookInFlight.delete(id);
			}
		});
	}
}

/** Queues looks for one batch request a moment later. */
function requestLooks(steamIds: readonly string[]): void {
	for (const id of steamIds) {
		if (needsLook(id)) {
			lookInFlight.add(id);
			lookQueue.add(id);
		}
	}
	if (lookQueue.size > 0 && lookTimer === null) {
		lookTimer = setTimeout(flushLooks, 16);
	}
}

function answerOf(entry: LookEntry | undefined): Answer<CosmeticLoadout> {
	if (!entry) {
		return LOADING;
	}
	return entry.status === "ready"
		? { data: entry.data, status: "ready" }
		: entry.status === "missing"
			? MISSING
			: entry.status === "error"
				? ERROR
				: LOADING;
}

/** Another merc's equipped look, for profiles, party bar, run report. */
export function usePlayerLook(steamId: string | null): Answer<CosmeticLoadout> {
	const looks = useSyncExternalStore(
		looksStore.subscribe,
		looksStore.get,
		looksStore.get
	);
	useEffect(() => {
		restoreLooks();
		if (steamId && needsLook(steamId)) {
			askOne(steamId).catch(() => {
				lookInFlight.delete(steamId);
			});
		}
	}, [steamId]);
	const entry = steamId ? looks.get(steamId) : undefined;
	return useMemo(() => (steamId ? answerOf(entry) : MISSING), [steamId, entry]);
}

/** Many mercs at once, for leaderboards (one request per page). */
export function usePlayerLooks(
	steamIds: readonly string[]
): ReadonlyMap<string, CosmeticLoadout> {
	const looks = useSyncExternalStore(
		looksStore.subscribe,
		looksStore.get,
		looksStore.get
	);
	const key = [...new Set(steamIds.filter(Boolean))].sort().join(",");
	useEffect(() => {
		restoreLooks();
		if (key) {
			requestLooks(key.split(","));
		}
	}, [key]);
	return useMemo(() => {
		const found = new Map<string, CosmeticLoadout>();
		for (const id of key ? key.split(",") : []) {
			const entry = looks.get(id);
			if (entry?.status === "ready") {
				found.set(id, entry.data);
			}
		}
		return found;
	}, [key, looks]);
}
