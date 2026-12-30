// Low performance mode in the browser: reads the device (detect.ts), keeps
// the player's choice and the slow-frames finding in localStorage, and tells
// every reader when either changes, in this tab and in others. The choice is
// a device's, like the sound levels: a phone and a desktop of one player
// want different answers, so it is not sent to the API.
//
// Scenes ask lowPerfOn() right before they start, so three.js is never
// imported while the mode is on; components re-run with useLowPerf().

import { useSyncExternalStore } from "react";

import { letContextGo } from "@/lib/gpu-queue";

import {
	autoReason,
	type DeviceSignals,
	LOW_PERF_KEY,
	LOW_PERF_MARK,
	LOW_PERF_OFF,
	type LowPerfChoice,
	type LowPerfState,
	parseChoice,
	resolveLowPerf,
	SLOW_FRAMES_KEY,
} from "./detect";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

let state: LowPerfState | null = null;
let webgl: boolean | null = null;
const listeners = new Set<() => void>();

function readKey(key: string): string | null {
	try {
		return window.localStorage.getItem(key);
	} catch {
		// Private mode: nothing kept.
		return null;
	}
}

function writeKey(key: string, value: string | null) {
	try {
		if (value === null) {
			window.localStorage.removeItem(key);
		} else {
			window.localStorage.setItem(key, value);
		}
	} catch {
		// Nowhere to keep it: it still holds until the page closes.
	}
}

/** Whether the device can draw WebGL at all. One probe per page: handing its
 * context back makes the page wait for the graphics card, for seconds while a
 * scene loads (lib/gpu-queue). */
export function hasWebGL(): boolean {
	if (webgl === null) {
		try {
			const probe = document.createElement("canvas");
			const context = probe.getContext("webgl2") ?? probe.getContext("webgl");
			if (context) {
				letContextGo(context);
			}
			webgl = Boolean(context);
		} catch {
			webgl = false;
		}
	}
	return webgl;
}

function readSignals(): DeviceSignals {
	const nav = navigator as Navigator & {
		connection?: { saveData?: boolean };
		deviceMemory?: number;
	};
	return {
		cores: nav.hardwareConcurrency || 0,
		memory: typeof nav.deviceMemory === "number" ? nav.deviceMemory : undefined,
		reducedMotion:
			typeof window.matchMedia === "function" &&
			window.matchMedia(REDUCED_MOTION).matches,
		saveData: nav.connection?.saveData === true,
		slowFrames: readKey(SLOW_FRAMES_KEY) === "1",
		webgl: hasWebGL(),
	};
}

function compute(): LowPerfState {
	return resolveLowPerf(
		parseChoice(readKey(LOW_PERF_KEY)),
		autoReason(readSignals())
	);
}

function refresh() {
	const next = compute();
	const last = state;
	if (
		last &&
		last.on === next.on &&
		last.choice === next.choice &&
		last.reason === next.reason
	) {
		return;
	}
	state = next;
	for (const listener of listeners) {
		listener();
	}
}

let watching = false;

/** Follows the system's motion setting and other tabs' changes. */
function watchDevice() {
	if (watching) {
		return;
	}
	watching = true;
	window.addEventListener("storage", (event) => {
		if (event.key === LOW_PERF_KEY || event.key === SLOW_FRAMES_KEY) {
			refresh();
		}
	});
	if (typeof window.matchMedia === "function") {
		window.matchMedia(REDUCED_MOTION).addEventListener("change", refresh);
	}
}

/** The mode now; off on the server. */
export function lowPerfState(): LowPerfState {
	if (typeof window === "undefined") {
		return LOW_PERF_OFF;
	}
	if (!state) {
		state = compute();
		watchDevice();
	}
	return state;
}

/** True while 3D scenes and heavy effects are left out. */
export function lowPerfOn(): boolean {
	return lowPerfState().on;
}

/** Keeps the player's choice; null hands it back to the device. */
export function setLowPerfChoice(choice: LowPerfChoice) {
	writeKey(LOW_PERF_KEY, choice);
	refresh();
}

/** A 3D scene ran too slowly here (frame-watch.ts): kept, so the device is
 * measured once and the scenes never come and go. */
export function markSlowFrames() {
	writeKey(SLOW_FRAMES_KEY, "1");
	refresh();
}

export function subscribeLowPerf(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** The mode, for components; the server renders it off. */
export function useLowPerf(): LowPerfState {
	return useSyncExternalStore(
		subscribeLowPerf,
		lowPerfState,
		() => LOW_PERF_OFF
	);
}

/** Puts the mark on <html> that low-perf.css keys on. */
export function markDocument(on: boolean) {
	document.documentElement.toggleAttribute(LOW_PERF_MARK, on);
}
