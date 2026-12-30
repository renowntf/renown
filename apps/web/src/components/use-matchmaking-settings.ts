"use client";

// The signed-in player's matchmaking settings (game-data
// matchmaking-settings.ts), as the site reads and saves them on
// /api/renown/matchmaking-settings. One store for the page: the lobby's ping
// line, the Matchmaking settings dialog and the Esc menu all see the same
// settings and whether the dialog is open. The settings are read once, and
// again when the dialog opens after a read that failed; a change shows and is
// saved at once, and the changes right after it go together a second later
// (lib/save-soon.ts). When the API pushes settings changes (Renown events),
// `applySettings` is where they come in.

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

/** Settings from the API (the first read, or a pushed change). */
export function applySettings(value: unknown) {
	set({ load: "ready", settings: readMatchmakingSettings(value) });
}

async function load() {
	set({ load: "loading" });
	try {
		const response = await fetch(endpoint(), {
			cache: "no-store",
			credentials: "include",
		});
		if (!response.ok) {
			set({ load: "error" });
			return;
		}
		applySettings(await response.json());
	} catch {
		set({ load: "error" });
	}
}

async function save(settings: MatchmakingSettings): Promise<boolean> {
	try {
		const response = await fetch(endpoint(), {
			body: JSON.stringify(settings),
			cache: "no-store",
			credentials: "include",
			headers: { "Content-Type": "application/json" },
			keepalive: true,
			method: "PUT",
		});
		if (response.status === 429) {
			saver.later(settings);
			return false;
		}
		if (!response.ok) {
			toast.error("Your matchmaking settings were not saved. Try again.");
		}
		return response.ok;
	} catch {
		toast.error("Could not reach Renown to save your matchmaking settings.");
		return false;
	}
}

const saver = saveSoon<MatchmakingSettings>({
	gapMs: MATCHMAKING_SETTINGS_GAP_MS,
	pauseMs: SAVE_AFTER_MS,
	// What is on screen by now, which may be newer.
	send: (settings) => save(store.settings ?? settings),
});

/** Leaving the page does not lose a change that waits for its pause. */
function saveOnLeaving() {
	if (document.visibilityState === "hidden") {
		void saver.flush();
	}
}

/** Changes settings on screen, and saves them. */
export function updateSettings(patch: Partial<MatchmakingSettings>) {
	if (!store.settings) {
		return;
	}
	const settings = { ...store.settings, ...patch };
	set({ settings });
	// Added again it is still one listener.
	document.addEventListener("visibilitychange", saveOnLeaving);
	saver.change(settings);
}

/**
 * The auto-queue setting changed elsewhere (the post-match toggle saved it
 * already): shows it here too, without saving again.
 */
export function noteAutoQueue(on: boolean) {
	if (store.settings && store.settings.autoQueue !== on) {
		set({ settings: { ...store.settings, autoQueue: on } });
	}
}

/** Opens the dialog. Settings that did not load are read again. */
export function openMatchmakingSettings() {
	set({ open: true });
	if (store.load === "idle" || store.load === "error") {
		void load();
	}
}

export function closeMatchmakingSettings() {
	set({ open: false });
}

/**
 * The settings, read once when `enabled` (signed in with Steam). Null until
 * they are in.
 */
export function useMatchmakingSettings(enabled: boolean): Store {
	useEffect(() => {
		if (!enabled) {
			// Signed out: the next player reads their own.
			if (store.settings || store.open) {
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
