"use client";

// The menu music player: one track at a time, picked at random for the
// season's theme (music-tracks.ts), through the Music channel of the site's
// mixer (sound.ts), so the Music and Master sliders set it. While the
// ConTracker's screen is on, it plays the ConTracker's own radio instead, as
// the game does, and goes back to the menu music when the screen goes off.
//
// It starts with the visitor's first click or key press, as the sounds do.
// It stops while the tab is hidden, while TF2 opens from the site, once the
// queue finds the merc a game and while they play it (game-found.ts), on the
// pages the game shows in its MOTD window, for the whole visit when the site
// is open in that window, on any page with no sound menu to stop it, and
// whenever Music is at zero or sound is off; a stopped player downloads
// nothing (music-holds.ts).

import type { SeasonalThemeId } from "@renown/game-data";
import { useSyncExternalStore } from "react";
import { firstHolds, type MusicHold, musicWanted } from "./music-holds";
import {
	type MusicPlace,
	type MusicTrack,
	pickTrack,
	RECENT_LIMIT,
	trackFitsPlace,
	trackUrl,
} from "./music-tracks";
import { musicOutput, unlockSound } from "./sound";
import { getSoundSettings, subscribeSoundSettings } from "./sound-settings";

const RECENT_KEY = "renown:music-recent";
const FADE_S = 0.6;
/** After this many tracks in a row fail to load, wait for the next skip. */
const MAX_FAILURES = 3;

export interface MusicNow {
	playing: boolean;
	track: MusicTrack | null;
}

let now: MusicNow = { playing: false, track: null };
let theme: SeasonalThemeId = "foundry";
let place: MusicPlace = "menu";
let allowed = false;
const holds = firstHolds();
let controls = 0;
let failures = 0;

let element: HTMLAudioElement | null = null;
let fader: GainNode | null = null;
let stopTimer: number | undefined;
let swapTimer: number | undefined;

const listeners = new Set<() => void>();

function publish(next: MusicNow) {
	if (next.playing === now.playing && next.track === now.track) {
		return;
	}
	now = next;
	for (const listener of listeners) {
		listener();
	}
}

function readRecent(): string[] {
	try {
		const saved: unknown = JSON.parse(
			window.localStorage.getItem(RECENT_KEY) ?? "[]"
		);
		return Array.isArray(saved)
			? saved.filter((id): id is string => typeof id === "string")
			: [];
	} catch {
		return [];
	}
}

/** The next track for the theme and the place. */
function nextTrack(): MusicTrack {
	return pickTrack(theme, readRecent(), Math.random, place);
}

function remember(track: MusicTrack) {
	const recent = [...readRecent(), track.id].slice(-RECENT_LIMIT);
	try {
		window.localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
	} catch {
		// Private mode: repeats are a little more likely, nothing else.
	}
}

function wanted(): boolean {
	return musicWanted({ allowed, holds, settings: getSoundSettings() });
}

/** The element and its fader, made once and wired into the mixer. */
function player(): { audio: HTMLAudioElement; gain: GainNode } | null {
	if (element && fader) {
		return { audio: element, gain: fader };
	}
	const out = musicOutput();
	if (!out) {
		return null;
	}
	const audio = new Audio();
	audio.preload = "auto";
	const gain = out.context.createGain();
	gain.gain.value = 0;
	out.context.createMediaElementSource(audio).connect(gain).connect(out.input);
	audio.addEventListener("ended", () => {
		failures = 0;
		if (wanted()) {
			startTrack(nextTrack());
		} else {
			publish({ playing: false, track: null });
		}
	});
	audio.addEventListener("playing", () => {
		failures = 0;
	});
	audio.addEventListener("error", () => {
		failures += 1;
		if (failures < MAX_FAILURES && wanted()) {
			startTrack(nextTrack());
		} else {
			publish({ playing: false, track: now.track });
		}
	});
	element = audio;
	fader = gain;
	return { audio, gain };
}

function fadeTo(gain: GainNode, value: number) {
	const out = musicOutput();
	if (!out) {
		return;
	}
	const at = out.context.currentTime;
	gain.gain.cancelScheduledValues(at);
	gain.gain.setValueAtTime(gain.gain.value, at);
	gain.gain.linearRampToValueAtTime(value, at + FADE_S);
}

function startTrack(track: MusicTrack) {
	const parts = player();
	if (!parts) {
		return;
	}
	window.clearTimeout(stopTimer);
	remember(track);
	window.clearTimeout(swapTimer);
	parts.audio.src = trackUrl(track);
	parts.gain.gain.value = 0;
	publish({ playing: true, track });
	parts.audio
		.play()
		.then(() => fadeTo(parts.gain, 1))
		.catch(() => {
			// Refused (no click yet, or a browser rule): try again on the next.
			publish({ playing: false, track });
		});
}

function resume() {
	const parts = player();
	if (!parts) {
		return;
	}
	const { track } = now;
	if (!(track && trackFitsPlace(track, theme, place)) || parts.audio.ended) {
		startTrack(nextTrack());
		return;
	}
	window.clearTimeout(stopTimer);
	publish({ playing: true, track });
	parts.audio
		.play()
		.then(() => fadeTo(parts.gain, 1))
		.catch(() => publish({ playing: false, track }));
}

function pause() {
	const parts = element && fader ? { audio: element, gain: fader } : null;
	publish({ playing: false, track: now.track });
	if (!parts || parts.audio.paused) {
		return;
	}
	fadeTo(parts.gain, 0);
	window.clearTimeout(stopTimer);
	stopTimer = window.setTimeout(() => parts.audio.pause(), FADE_S * 1000);
}

function sync() {
	if (wanted()) {
		if (!now.playing) {
			resume();
		}
	} else if (now.playing) {
		pause();
	}
}

subscribeSoundSettings(() => {
	if (typeof window !== "undefined") {
		sync();
	}
});

/** Call from the visitor's first click or key press: music may start. */
export function allowMusic() {
	unlockSound();
	if (!allowed) {
		allowed = true;
		sync();
	}
}

/** The season's theme. A track that does not fit it gives way at once. */
export function setMusicTheme(next: SeasonalThemeId) {
	if (next === theme) {
		return;
	}
	theme = next;
	if (now.track && !trackFitsPlace(now.track, theme, place) && now.playing) {
		startTrack(nextTrack());
	}
}

/** The menus or the ConTracker. Moving between them fades the track out and
 * the other place's music in; a paused player picks the right one when it
 * starts again. */
export function setMusicPlace(next: MusicPlace) {
	if (next === place) {
		return;
	}
	place = next;
	const parts = element && fader ? { audio: element, gain: fader } : null;
	if (!(parts && now.playing)) {
		return;
	}
	fadeTo(parts.gain, 0);
	window.clearTimeout(swapTimer);
	swapTimer = window.setTimeout(() => {
		if (wanted()) {
			startTrack(nextTrack());
		}
	}, FADE_S * 1000);
}

/** Holds the music for a reason, or lets that reason go. */
export function holdMusic(reason: MusicHold, held: boolean) {
	if (held) {
		holds.add(reason);
	} else {
		holds.delete(reason);
	}
	sync();
}

/** A sound menu that can stop the music is on the page; call the returned
 * function when it goes. Music plays only while one is. */
export function showMusicControl(): () => void {
	controls += 1;
	holdMusic("control", false);
	return () => {
		controls -= 1;
		if (controls === 0) {
			holdMusic("control", true);
		}
	};
}

/** The next random track, now. */
export function skipMusic() {
	failures = 0;
	if (wanted()) {
		startTrack(nextTrack());
	}
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

const SERVER_NOW: MusicNow = { playing: false, track: null };

/** What the music player is doing, for the menu. */
export function useMusicNow(): MusicNow {
	return useSyncExternalStore(
		subscribe,
		() => now,
		() => SERVER_NOW
	);
}
