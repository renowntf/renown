"use client";

// The visitor's sound settings, kept on this device: sound on or off, and
// three levels, as in TF2's own audio options. Master sets everything; Music
// and Effects set the menu music and the menu sounds under it.
//
// Older visits saved one level for the sounds (`volume`); it becomes the
// Effects level, so nobody's site gets louder after this change.

import { useSyncExternalStore } from "react";

const STORE_KEY = "renown:sound";

export type SoundChannel = "effects" | "master" | "music";

export const SOUND_CHANNELS: readonly SoundChannel[] = [
	"master",
	"music",
	"effects",
];

export interface SoundSettings {
	/** 0 to 1, the menu sounds. */
	effects: number;
	/** 0 to 1, everything. */
	master: number;
	/** 0 to 1, the menu music. 0 also stops it downloading. */
	music: number;
	muted: boolean;
}

export const DEFAULT_SOUND_SETTINGS: SoundSettings = {
	effects: 0.6,
	master: 1,
	music: 0.35,
	muted: false,
};

function level(value: unknown, fallback: number): number {
	return typeof value === "number" && value >= 0 && value <= 1
		? value
		: fallback;
}

/** Reads a saved value, old or new shape. Anything else gives the defaults. */
export function parseSoundSettings(saved: unknown): SoundSettings {
	if (typeof saved !== "object" || saved === null) {
		return DEFAULT_SOUND_SETTINGS;
	}
	const value = saved as Partial<SoundSettings> & { volume?: unknown };
	return {
		effects: level(
			value.effects ?? value.volume,
			DEFAULT_SOUND_SETTINGS.effects
		),
		master: level(value.master, DEFAULT_SOUND_SETTINGS.master),
		music: level(value.music, DEFAULT_SOUND_SETTINGS.music),
		muted: value.muted === true,
	};
}

/** What a change of this site's storage in another tab says: the settings
 * kept there now, or null when it is not about them. A cleared storage names
 * no key. */
export function soundFromOtherTab(event: {
	key: string | null;
	newValue: string | null;
}): SoundSettings | null {
	if (event.key !== null && event.key !== STORE_KEY) {
		return null;
	}
	try {
		return parseSoundSettings(JSON.parse(event.newValue ?? "null"));
	} catch {
		return DEFAULT_SOUND_SETTINGS;
	}
}

function readSettings(): SoundSettings {
	if (typeof window === "undefined") {
		return DEFAULT_SOUND_SETTINGS;
	}
	try {
		return parseSoundSettings(
			JSON.parse(window.localStorage.getItem(STORE_KEY) ?? "null")
		);
	} catch {
		// Private mode, or a value this code did not write: use the defaults.
		return DEFAULT_SOUND_SETTINGS;
	}
}

let settings = readSettings();
const listeners = new Set<() => void>();

export function subscribeSoundSettings(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function getSoundSettings(): SoundSettings {
	return settings;
}

function applySettings(next: SoundSettings) {
	settings = next;
	for (const listener of listeners) {
		listener();
	}
}

// Another open tab of the site changed them: this one follows, so it goes
// quiet too, and its next change does not bring old settings back.
if (typeof window !== "undefined") {
	window.addEventListener("storage", (event) => {
		const next = soundFromOtherTab(event);
		if (next) {
			applySettings(next);
		}
	});
}

function changeSettings(next: SoundSettings) {
	try {
		window.localStorage.setItem(STORE_KEY, JSON.stringify(next));
	} catch {
		// Nowhere to keep it: it still holds until the page is closed.
	}
	applySettings(next);
}

export function setSoundMuted(muted: boolean) {
	changeSettings({ ...settings, muted });
}

export function setSoundLevel(channel: SoundChannel, value: number) {
	changeSettings({ ...settings, [channel]: level(value, settings[channel]) });
}

/** The visitor's sound settings. The server always renders the defaults. */
export function useSoundSettings(): SoundSettings {
	return useSyncExternalStore(
		subscribeSoundSettings,
		getSoundSettings,
		() => DEFAULT_SOUND_SETTINGS
	);
}
