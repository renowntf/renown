// Other mercs' looks kept in this browser between visits, so a card draws
// the kept look at once. A kept look keeps the time it was asked for, so one
// older than LOOK_TTL_MS (player-looks.ts) is asked for again.

import type { Answer } from "./cosmetics-answer";
import { parseLoadout } from "./parse-cosmetics";
import type { CosmeticLoadout } from "./types";

/** A merc's look and when it was asked for. */
export type LookEntry = Answer<CosmeticLoadout> & { at: number };

/** Looks kept in the browser between visits: how long, and how many. */
const LOOKS_KEY = "renown.cosmetic-looks.v1";
const LOOKS_KEEP_MS = 7 * 24 * 3_600_000;
const LOOKS_KEEP_MAX = 300;

/**
 * `current` with the looks kept in this browser added (a look already there
 * wins), or null when nothing could be read.
 */
export function withKeptLooks(
	current: ReadonlyMap<string, LookEntry>
): Map<string, LookEntry> | null {
	try {
		const kept: unknown = JSON.parse(
			window.localStorage.getItem(LOOKS_KEY) ?? "null"
		);
		if (kept === null || typeof kept !== "object" || Array.isArray(kept)) {
			return null;
		}
		const now = Date.now();
		const next = new Map(current);
		for (const [steamId, value] of Object.entries(kept)) {
			const entry = value as { at?: unknown; look?: unknown } | null;
			const at = typeof entry?.at === "number" ? entry.at : Number.NaN;
			const loadout = parseLoadout(entry?.look);
			if (
				loadout &&
				!next.has(steamId) &&
				at <= now &&
				now - at < LOOKS_KEEP_MS
			) {
				// The old time stays, so a look past LOOK_TTL_MS is asked for again.
				next.set(steamId, { at, data: loadout, status: "ready" });
			}
		}
		return next;
	} catch {
		// No storage (private window) or a broken entry: start empty.
		return null;
	}
}

/** Keeps the newest ready looks in this browser. */
export function keepLooks(looks: ReadonlyMap<string, LookEntry>): void {
	if (typeof window === "undefined") {
		return;
	}
	try {
		const ready = [...looks]
			.filter(([, entry]) => entry.status === "ready")
			.sort((a, b) => b[1].at - a[1].at)
			.slice(0, LOOKS_KEEP_MAX);
		const kept: Record<string, { at: number; look: CosmeticLoadout }> = {};
		for (const [steamId, entry] of ready) {
			if (entry.status === "ready") {
				kept[steamId] = { at: entry.at, look: entry.data };
			}
		}
		window.localStorage.setItem(LOOKS_KEY, JSON.stringify(kept));
	} catch {
		// Storage is full or off: the looks stay for this page only.
	}
}
