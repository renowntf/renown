// Measures the frame rate once a 3D scene is up, once per device: after a
// short warm-up (shaders, textures going to the GPU) the gaps between frames
// are timed for a few seconds, and a device that stays under 30 frames a
// second is marked slow (store.ts), which turns low performance mode on.
// The finding is kept, so the scenes go once and never come back on their
// own. Nothing is measured while the player has chosen either way, or while
// the tab is hidden (the browser slows its frames then).

import { isSlowSample } from "./detect";
import { lowPerfState, markSlowFrames } from "./store";

const WARM_UP_MS = 1500;
const SAMPLE_MS = 3000;

let running = false;
let done = false;

/** Call when a 3D scene draws its first frame; the first call measures. */
export function watchFrameRate(): void {
	if (running || done || typeof window === "undefined") {
		return;
	}
	const now = lowPerfState();
	if (now.on || now.choice !== null) {
		return;
	}
	running = true;
	const gaps: number[] = [];
	let start = 0;
	let last = 0;
	let frame = 0;
	const stop = () => {
		running = false;
		window.clearTimeout(timer);
		window.cancelAnimationFrame(frame);
		document.removeEventListener("visibilitychange", onHidden);
	};
	// A hidden tab tells nothing: the next scene measures again.
	const onHidden = () => {
		if (document.hidden) {
			stop();
		}
	};
	const tick = (time: number) => {
		if (last) {
			gaps.push(time - last);
		} else {
			start = time;
		}
		last = time;
		if (time - start < SAMPLE_MS) {
			frame = window.requestAnimationFrame(tick);
			return;
		}
		stop();
		done = true;
		if (isSlowSample(gaps) && lowPerfState().choice === null) {
			markSlowFrames();
		}
	};
	document.addEventListener("visibilitychange", onHidden);
	const timer = window.setTimeout(() => {
		if (document.hidden) {
			stop();
		} else {
			frame = window.requestAnimationFrame(tick);
		}
	}, WARM_UP_MS);
}
