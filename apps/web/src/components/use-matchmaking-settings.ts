"use client";

// The signed-in player's matchmaking settings (game-data
// matchmaking-settings.ts), as the site reads and saves them on
// /api/renown/matchmaking-settings. One store for the page: the lobby's ping
// line, the Matchmaking settings dialog and the Esc menu all see the same
// settings and whether the dialog is open. The settings are read once, and
// again each time the dialog opens: another device may have changed them. A
// change shows and is saved at once, and the changes right after it go
// together a second later (lib/save-soon.ts). A save sends only what the
// player changed here, so it never puts an old setting back.

import { env } from "@renown/env/web";
import {
	MATCHMAKING_SETTINGS_GAP_MS,
	type MatchmakingSettings,
	readMatchmakingSettings,
} from "@renown/game-data";
import { useEffect, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { saveSoon } from "@/lib/save-soon";

/** A run of slider moves is saved together after this pause. */
const SAVE_AFTER_MS = 400;

export type SettingsLoad = "idle" | "loading" | "ready" | "error";

interface Store {
	load: SettingsLoad;
	open: boolean;
	settings: MatchmakingSettings | null;
}

type Changes = Partial<MatchmakingSettings>;

/** Changed on screen, and not sent yet. */
let unsaved: Changes = {};
/** Changed since the last read began: its answer may be older than these. */
let changedSinceRead: Changes = {};
/** Counts the reads: only the answer of the last one is shown. */
let reads = 0;

let store: Store = { load: "idle", open: false, settings: null };
const listeners = new Set<() => void>();

function set(next: Partial<Store>) {
	store = { ...store, ...next };
	for (const listener of listeners) {
		listener();
	}
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

function endpoint(): URL {
	return new URL(
		"/api/renown/matchmaking-settings",
		env.NEXT_PUBLIC_SERVER_URL
	);
}

/** Reads the settings. Those on screen stay there until the answer is in. */
async function load() {
	reads += 1;
	const read = reads;
	changedSinceRead = {};
	set({ load: "loading" });
	// A change on its way arrives first, so the answer has it.
	await saver.flush();
	if (read !== reads) {
		return;
	}
	changedSinceRead = { ...unsaved, ...changedSinceRead };
	let next: Partial<Store> = { load: "error" };
	try {
		const response = await fetch(endpoint(), {
			cache: "no-store",
			credentials: "include",
		});
		if (response.ok) {
			const stored = readMatchmakingSettings(await response.json());
			next = { load: "ready", settings: { ...stored, ...changedSinceRead } };
		}
	} catch {
		// No answer: an error, as set above.
	}
	if (read === reads) {
		set(next);
	}
}

/** Sends the changes that wait. */
async function save(): Promise<boolean> {
	const changes = unsaved;
	unsaved = {};
	if (Object.keys(changes).length === 0) {
		return true;
	}
	try {
		const response = await fetch(endpoint(), {
			body: JSON.stringify(changes),
			cache: "no-store",
			credentials: "include",
			headers: { "Content-Type": "application/json" },
			keepalive: true,
			method: "PUT",
		});
		if (response.status === 429) {
			unsaved = { ...changes, ...unsaved };
			saver.later(unsaved);
			return false;
		}
		if (response.ok) {
			return true;
		}
		toast.error("Your matchmaking settings were not saved. Try again.");
	} catch {
		toast.error("Could not reach Renown to save your matchmaking settings.");
	}
	// The screen goes back to what the API has.
	void load();
	return false;
}

const saver = saveSoon<Changes>({
	gapMs: MATCHMAKING_SETTINGS_GAP_MS,
	pauseMs: SAVE_AFTER_MS,
	send: save,
});

/** Leaving the page does not lose a change that waits for its pause. */
function saveOnLeaving() {
	if (document.visibilityState === "hidden") {
		void saver.flush();
	}
}

/** Changes settings on screen, and saves them. */
export function updateSettings(patch: Changes) {
	if (!store.settings) {
		return;
	}
	unsaved = { ...unsaved, ...patch };
	changedSinceRead = { ...changedSinceRead, ...patch };
	set({ settings: { ...store.settings, ...patch } });
	// Added again it is still one listener.
	document.addEventListener("visibilitychange", saveOnLeaving);
	saver.change(unsaved);
}

/**
 * The auto-queue setting changed elsewhere (the post-match toggle saved it
 * already): shows it here too, without saving again.
 */
export function noteAutoQueue(on: boolean) {
	changedSinceRead = { ...changedSinceRead, autoQueue: on };
	if (store.settings && store.settings.autoQueue !== on) {
		set({ settings: { ...store.settings, autoQueue: on } });
	}
}

/** Opens the dialog, and reads the settings again. */
export function openMatchmakingSettings() {
	set({ open: true });
	if (store.load !== "loading") {
		void load();
	}
}

export function closeMatchmakingSettings() {
	set({ open: false });
}

/**
 * The settings, first read when `enabled` (signed in with Steam). Null until
 * they are in.
 */
export function useMatchmakingSettings(enabled: boolean): Store {
	useEffect(() => {
		if (!enabled) {
			// Signed out: the next player reads their own.
			if (store.settings || store.open) {
				reads += 1;
				unsaved = {};
				set({ load: "idle", open: false, settings: null });
			}
			return;
		}
		if (store.load === "idle" || store.load === "error") {
			void load();
		}
	}, [enabled]);
	const current = useSyncExternalStore(
		subscribe,
		() => store,
		() => store
	);
	return enabled ? current : { load: "idle", open: false, settings: null };
}
