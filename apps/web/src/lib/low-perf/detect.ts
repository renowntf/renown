// Low performance mode, the rules without the browser: what about a device
// turns the mode on by itself, how the player's own choice beats that, the
// one line the settings show for it, and when a measured frame rate counts
// as too slow. The browser side is store.ts; frame-watch.ts measures.

/** The player's choice, kept on the device; null leaves it to the device. */
export type LowPerfChoice = "on" | "off" | null;

/** Why the device turned the mode on by itself. */
export type LowPerfReason =
	| "no-webgl"
	| "memory"
	| "cores"
	| "save-data"
	| "reduced-motion"
	| "slow-frames";

/** What the browser tells about the device. */
export interface DeviceSignals {
	/** Logical cores (navigator.hardwareConcurrency); 0 when unknown. */
	cores: number;
	/** Gigabytes (navigator.deviceMemory); undefined where not told. */
	memory: number | undefined;
	/** The system asks for less motion. */
	reducedMotion: boolean;
	/** The browser's data saver is on. */
	saveData: boolean;
	/** An earlier 3D scene on this device ran too slowly (frame-watch.ts). */
	slowFrames: boolean;
	/** A WebGL context could be made. */
	webgl: boolean;
}

export interface LowPerfState {
	choice: LowPerfChoice;
	/** Whether 3D scenes and heavy effects are left out. */
	on: boolean;
	/** What on the device would turn it on, whatever the choice; null when
	 * nothing would. */
	reason: LowPerfReason | null;
}

/** Devices with this much memory or less get the mode, in gigabytes. */
export const LOW_MEMORY_GB = 2;
/** Devices with this many cores or fewer get the mode. */
export const FEW_CORES = 2;
/** Below this many frames a second a 3D scene counts as slow. */
export const SLOW_FPS = 30;
/** The shortest measured stretch that can judge a device, in ms. */
export const MIN_SAMPLE_MS = 2000;

export const LOW_PERF_KEY = "renown:low-perf";
export const SLOW_FRAMES_KEY = "renown:low-perf-slow";
/** On <html> while the mode is on (low-perf.css). */
export const LOW_PERF_MARK = "data-low-perf";

export const LOW_PERF_OFF: LowPerfState = {
	choice: null,
	on: false,
	reason: null,
};

/** The first thing about the device that calls for the mode, or null. */
export function autoReason(signals: DeviceSignals): LowPerfReason | null {
	if (!signals.webgl) {
		return "no-webgl";
	}
	if (signals.memory !== undefined && signals.memory <= LOW_MEMORY_GB) {
		return "memory";
	}
	if (signals.cores > 0 && signals.cores <= FEW_CORES) {
		return "cores";
	}
	if (signals.saveData) {
		return "save-data";
	}
	if (signals.reducedMotion) {
		return "reduced-motion";
	}
	return signals.slowFrames ? "slow-frames" : null;
}

/** The player's choice wins; without one, the device decides. */
export function resolveLowPerf(
	choice: LowPerfChoice,
	reason: LowPerfReason | null
): LowPerfState {
	return { choice, on: choice ? choice === "on" : reason !== null, reason };
}

/** A kept choice, or null for anything this code did not write. */
export function parseChoice(raw: string | null | undefined): LowPerfChoice {
	return raw === "on" || raw === "off" ? raw : null;
}

const REASON_TEXT: Record<LowPerfReason, string> = {
	cores: "this device has two processor cores or fewer",
	memory: "this device has 2 GB of memory or less",
	"no-webgl": "this browser can't draw 3D",
	"reduced-motion": "your device asks for less motion",
	"save-data": "your browser is saving data",
	"slow-frames": `3D ran below ${SLOW_FPS} frames a second here`,
};

/** The one line under the switch: why it is on, or what it does. */
export function lowPerfLine(state: LowPerfState): string {
	if (state.choice === "on") {
		return "On by your choice.";
	}
	if (state.choice === "off") {
		return state.reason
			? `Off by your choice, though ${REASON_TEXT[state.reason]}.`
			: "Off by your choice.";
	}
	if (state.on && state.reason) {
		return `Turned on automatically: ${REASON_TEXT[state.reason]}.`;
	}
	return "Still pictures instead of 3D and moving effects. Turns on by itself on a slow device.";
}

/**
 * Whether measured frame gaps (ms between frames) show a device that cannot
 * keep a 3D scene above SLOW_FPS: over at least MIN_SAMPLE_MS, both the
 * average rate and the median gap are too slow, so one long frame (a
 * garbage collection, a font landing) never decides it.
 */
export function isSlowSample(gaps: readonly number[]): boolean {
	const total = gaps.reduce((sum, gap) => sum + gap, 0);
	if (gaps.length < 2 || total < MIN_SAMPLE_MS) {
		return false;
	}
	const sorted = [...gaps].sort((a, b) => a - b);
	const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
	const fps = (gaps.length * 1000) / total;
	return fps < SLOW_FPS && median > 1000 / SLOW_FPS;
}
