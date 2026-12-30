"use client";

// The site's sounds. Every file in /assets/sounds is one of Team Fortress 2's
// own sounds (menu, backpack, store, ConTracker, matchmaking), taken from the
// game's sound archive; assets/README.md lists which is which.
//
// Nothing plays before the visitor has clicked or pressed a key once: browsers
// do not allow it, and a page that makes noise on arrival is rude. The
// settings (sound-settings.ts) are kept on this device; the menu music
// (music.ts) plays through the same mixer.

import { getSoundSettings, subscribeSoundSettings } from "./sound-settings";

const BASE_URL = "/assets/sounds/";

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
	"crate-open": ["mp3", 0.3],
	"crate-shake": ["mp3", 0.5],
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
	"map-close": ["mp3", 0.45],
	"map-open": ["mp3", 0.5],
	medal: ["mp3", 0.45],
	// The Mann Up loot screen's crate smashes (run-debrief-mannup.tsx), in
	// TF2's own mix: common 0.7, rare 0.8, ultra rare 1 of the game's level.
	"mvm-smash": ["mp3", 0.24],
	"mvm-smash-rare": ["mp3", 0.4],
	"mvm-smash-ultra": ["mp3", 0.62],
	node: ["mp3", 0.8],
	"node-absent": ["mp3", 0.65],
	notify: ["mp3", 0.28],
	"panel-close": ["wav", 0.9],
	"panel-open": ["wav", 0.9],
	"pass-buy": ["mp3", 0.5],
	"ping-available": ["mp3", 0.6],
	"ping-progress": ["mp3", 1],
	purchase: ["mp3", 0.45],
	"purchase-stamp": ["mp3", 0.7],
	quack: ["mp3", 0.34],
	"quack-2": ["mp3", 0.34],
	"quack-3": ["mp3", 0.28],
	queue: ["mp3", 0.34],
	release: ["wav", 0.7],
	tab: ["wav", 0.8],
	"unbox-rare": ["mp3", 0.35],
	"unbox-reveal": ["mp3", 0.55],
	"unbox-unusual": ["mp3", 0.3],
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

/** Only for moments that are rare, so not fetched ahead. The matchmaking
 * sounds ("queue", "join") are not among them: a sound fetched on the spot
 * misses its moment (MAX_DELAY_MS) and is dropped. */
const ON_DEMAND = new Set<SoundId>(["pass-buy"]);

// ---------- The mixer ----------
//
// effects ─┐
//          ├─ master ─ speakers
// music ───┘
// Each is a gain set from the settings, so a slider moves at once, also for a
// sound already playing.

let context: AudioContext | null = null;
let master: GainNode | null = null;
let effects: GainNode | null = null;
let music: GainNode | null = null;

function applySettings() {
	const audio = context;
	if (!(audio && master && effects && music)) {
		return;
	}
	const now = getSoundSettings();
	const at = audio.currentTime;
	master.gain.setTargetAtTime(now.muted ? 0 : now.master, at, 0.02);
	effects.gain.setTargetAtTime(now.effects, at, 0.02);
	music.gain.setTargetAtTime(now.music, at, 0.05);
}

subscribeSoundSettings(applySettings);

/** The audio context and the music channel, once sound is allowed. */
export function musicOutput(): {
	context: AudioContext;
	input: GainNode;
} | null {
	return context && music ? { context, input: music } : null;
}

// ---------- Playing ----------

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

/** How long after a press the audio starts. Starting it takes a slow phone
 * about a tenth of a second, so the page answers the press first. */
export const SOUND_START_MS = 50;

let starting = false;
/** Asked for between the press and the start: played once the audio is up. */
let early: Parameters<typeof playSound>[] = [];

/** For a listener on every press and key: starts the audio right after the
 * page has answered, or wakes it when it is already there. */
export function unlockSoundSoon() {
	if (context) {
		unlockSound();
		return;
	}
	if (starting) {
		return;
	}
	starting = true;
	window.setTimeout(() => {
		starting = false;
		unlockSound();
		const waiting = early;
		early = [];
		for (const sound of waiting) {
			playSound(...sound);
		}
	}, SOUND_START_MS);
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
	effects = context.createGain();
	music = context.createGain();
	const now = getSoundSettings();
	master.gain.value = now.muted ? 0 : now.master;
	effects.gain.value = now.effects;
	music.gain.value = now.music;
	effects.connect(master);
	music.connect(master);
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

/** Muted, or the effects turned all the way down. */
function silent(): boolean {
	const now = getSoundSettings();
	return now.muted || now.master === 0 || now.effects === 0;
}

/**
 * Plays a sound, if sound is on and allowed. Safe to call from anywhere.
 * A hidden tab stays quiet, except for `background` sounds: the matchmaking
 * calls a merc waits for in another window, as TF2 rings when a match is found.
 */
export function playSound(
	id: SoundId,
	options?: { background?: boolean; volume?: number }
) {
	const audio = context;
	const out = effects;
	if (!audio && starting) {
		early.push([id, options]);
		return;
	}
	if (
		!(audio && out) ||
		silent() ||
		(document.hidden && options?.background !== true)
	) {
		return;
	}
	if (audio.state === "suspended") {
		audio.resume().catch(() => undefined);
	}
	const asked = performance.now();
	load(id)
		.then((buffer) => {
			if (!buffer || silent() || performance.now() - asked > MAX_DELAY_MS) {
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
