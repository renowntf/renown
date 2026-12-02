"use client";

// The site's sounds. Every file in /assets/sounds is one of Team Fortress 2's
// own sounds (menu, backpack, store, ConTracker, matchmaking), taken from the
// game's sound archive; assets/README.md lists which is which.
//
// Nothing plays before the visitor has clicked or pressed a key once: browsers
// do not allow it, and a page that makes noise on arrival is rude. The choice
// to mute is kept on this device.

import { useSyncExternalStore } from "react";

const BASE_URL = "/assets/sounds/";
const STORE_KEY = "renown:sound";

/** How late a sound may start. A click that is heard half a second after it
 * happened is worse than no sound. */
const MAX_DELAY_MS = 450;

/** Each sound: its file type, and how loud it plays next to the others. The
 * game files differ a lot in level, so each gets a level here, set from the
 * measured loudness of its file. A plain click is the measure. */
const SOUNDS = {
	bought: ["mp3", 0.42],
	cart: ["mp3", 0.6],
	"class-demoman": ["mp3", 0.5],
	"class-engineer": ["mp3", 0.55],
	"class-heavy": ["mp3", 0.6],
	"class-medic": ["mp3", 0.5],
	"class-pyro": ["mp3", 0.45],
	"class-scout": ["mp3", 0.5],
	"class-sniper": ["mp3", 0.5],
	"class-soldier": ["mp3", 0.5],
	"class-spy": ["mp3", 0.45],
	click: ["wav", 0.8],
	collapse: ["mp3", 0.9],
	error: ["mp3", 0.28],
	expand: ["mp3", 0.6],
	"folder-close": ["mp3", 0.9],
	"folder-open": ["mp3", 0.9],
	hover: ["wav", 0.45],
	"item-bottle": ["mp3", 0.75],
	"item-drop": ["mp3", 0.45],
	"item-hover": ["wav", 0.6],
	"item-medal": ["mp3", 0.8],
	"item-paper": ["mp3", 0.7],
	"item-pick": ["mp3", 0.7],
	"item-token": ["mp3", 0.8],
	"item-weapon": ["wav", 0.8],
	join: ["mp3", 0.34],
	"level-up": ["mp3", 0.3],
	locked: ["mp3", 0.7],
	"map-open": ["mp3", 0.5],
	medal: ["mp3", 0.45],
	node: ["mp3", 0.8],
	notify: ["mp3", 0.28],
	"panel-close": ["wav", 0.9],
	"panel-open": ["wav", 0.9],
	"pass-buy": ["mp3", 0.5],
	quack: ["mp3", 0.34],
	"quack-2": ["mp3", 0.34],
	"quack-3": ["mp3", 0.28],
	queue: ["mp3", 0.34],
	release: ["wav", 0.7],
	tab: ["wav", 0.8],
	xp: ["mp3", 0.34],
} as const satisfies Record<string, readonly ["wav" | "mp3", number]>;

export type SoundId = keyof typeof SOUNDS;

export function isSoundId(value: string | null | undefined): value is SoundId {
	return typeof value === "string" && value in SOUNDS;
}

/** Fetched as soon as sound is first allowed, so the first click is on time.
 * The rest load in the background a moment later. */
const FIRST_SOUNDS: readonly SoundId[] = [
	"hover",
	"click",
	"tab",
	"panel-open",
	"item-hover",
];

/** Only for moments that are rare or not built here yet (the queue lobby will
 * use "queue"), so not fetched ahead. */
const ON_DEMAND = new Set<SoundId>(["queue", "pass-buy"]);

// ---------- Settings ----------

export interface SoundSettings {
	muted: boolean;
	/** 0 to 1. */
	volume: number;
}

const DEFAULT_SETTINGS: SoundSettings = { muted: false, volume: 0.6 };

function readSettings(): SoundSettings {
	if (typeof window === "undefined") {
		return DEFAULT_SETTINGS;
	}
	try {
		const saved: unknown = JSON.parse(
			window.localStorage.getItem(STORE_KEY) ?? "null"
		);
		if (typeof saved === "object" && saved !== null) {
			const { muted, volume } = saved as Partial<SoundSettings>;
			return {
				muted: muted === true,
				volume:
					typeof volume === "number" && volume >= 0 && volume <= 1
						? volume
						: DEFAULT_SETTINGS.volume,
			};
		}
	} catch {
		// Private mode, or a value this code did not write: use the defaults.
	}
	return DEFAULT_SETTINGS;
}

let settings = readSettings();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function changeSettings(next: SoundSettings) {
	settings = next;
	try {
		window.localStorage.setItem(STORE_KEY, JSON.stringify(next));
	} catch {
		// Nowhere to keep it: it still holds until the page is closed.
	}
	if (master && context) {
		master.gain.setTargetAtTime(
			next.muted ? 0 : next.volume,
			context.currentTime,
			0.02
		);
	}
	for (const listener of listeners) {
		listener();
	}
}

export function setSoundMuted(muted: boolean) {
	changeSettings({ ...settings, muted });
}

/** The visitor's sound settings. The server always renders them as on. */
export function useSoundSettings(): SoundSettings {
	return useSyncExternalStore(
		subscribe,
		() => settings,
		() => DEFAULT_SETTINGS
	);
}

// ---------- Playing ----------

let context: AudioContext | null = null;
let master: GainNode | null = null;
const buffers = new Map<SoundId, Promise<AudioBuffer | null>>();
/** What is playing on each channel, so a new sound can cut the old one. */
const playing = new Map<
	string,
	{ gain: GainNode; source: AudioBufferSourceNode }
>();

function load(id: SoundId): Promise<AudioBuffer | null> {
	const known = buffers.get(id);
	if (known) {
		return known;
	}
	const audio = context;
	if (!audio) {
		return Promise.resolve(null);
	}
	const loading = fetch(`${BASE_URL}${id}.${SOUNDS[id][0]}`)
		.then((response) => {
			if (!response.ok) {
				throw new Error(`sound ${id}: ${response.status}`);
			}
			return response.arrayBuffer();
		})
		.then((bytes) => audio.decodeAudioData(bytes))
		.catch(() => {
			// A failed download may work next time.
			buffers.delete(id);
			return null;
		});
	buffers.set(id, loading);
	return loading;
}

/** The class stings share a channel: picking a new class stops the last one.
 * Every other sound only cuts an earlier play of itself. */
function channelOf(id: SoundId): string {
	return id.startsWith("class-") ? "class" : id;
}

/**
 * Sound is allowed from the visitor's first click or key press. Call this from
 * that event: it starts the audio and fetches the sounds.
 */
export function unlockSound() {
	if (context) {
		if (context.state === "suspended") {
			context.resume().catch(() => undefined);
		}
		return;
	}
	const AudioContextClass =
		window.AudioContext ??
		(window as unknown as { webkitAudioContext?: typeof AudioContext })
			.webkitAudioContext;
	if (!AudioContextClass) {
		return;
	}
	context = new AudioContextClass();
	master = context.createGain();
	master.gain.value = settings.muted ? 0 : settings.volume;
	master.connect(context.destination);
	for (const id of FIRST_SOUNDS) {
		load(id);
	}
	const saveData =
		(navigator as { connection?: { saveData?: boolean } }).connection
			?.saveData === true;
	if (!saveData) {
		window.setTimeout(preloadRest, 1200);
	}
}

/** One file at a time, so a sound that is needed right now is never stuck in
 * a queue behind forty that are not. */
async function preloadRest() {
	for (const id of Object.keys(SOUNDS) as SoundId[]) {
		if (!ON_DEMAND.has(id)) {
			await load(id);
		}
	}
}

/** Plays a sound, if sound is on and allowed. Safe to call from anywhere. */
export function playSound(id: SoundId, options?: { volume?: number }) {
	const audio = context;
	const out = master;
	if (!(audio && out) || settings.muted || document.hidden) {
		return;
	}
	const asked = performance.now();
	load(id)
		.then((buffer) => {
			if (
				!buffer ||
				settings.muted ||
				performance.now() - asked > MAX_DELAY_MS
			) {
				return;
			}
			const channel = channelOf(id);
			const before = playing.get(channel);
			if (before) {
				// A quick fade, not a hard stop: a hard stop clicks.
				before.gain.gain.setTargetAtTime(0, audio.currentTime, 0.015);
				before.source.stop(audio.currentTime + 0.08);
			}
			const source = audio.createBufferSource();
			source.buffer = buffer;
			const gain = audio.createGain();
			gain.gain.value = SOUNDS[id][1] * (options?.volume ?? 1);
			source.connect(gain).connect(out);
			const entry = { gain, source };
			playing.set(channel, entry);
			source.onended = () => {
				if (playing.get(channel) === entry) {
					playing.delete(channel);
				}
			};
			source.start();
		})
		.catch(() => undefined);
}
