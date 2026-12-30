// Measures the frame rate once a 3D scene is up: after a short warm-up
// (shaders, textures going to the GPU) the gaps between frames are timed for
// a few seconds, and a device that stays under 30 frames a second is marked
// slow (store.ts), which turns low performance mode on. Each kind of scene is
// measured once per visit: a phone that keeps up with the small gold bar in
// the top bar may not keep up with a squad (#430). The finding is kept, so
// the scenes go once and never come back on their own. Nothing is measured
// while the player has chosen either way, or while the tab is hidden (the
// browser slows its frames then). A frame in which a scene was held back for
// a slow card (lib/stage-pace) is no frame of it: the gap goes on.

import { stageHeld } from "@/lib/stage-pace";

import { isSlowSample } from "./detect";
import { lowPerfState, markSlowFrames } from "./store";

export const WARM_UP_MS = 1500;
export const SAMPLE_MS = 3000;
/** The fewest gaps that can judge a device: one long first frame can fill the
 * whole sample by itself, and tells nothing about the ones after it. */
export const MIN_GAPS = 4;

/** The kinds of 3D scene, each a load of its own. */
export type SceneKind = "badge" | "icon" | "map" | "merc" | "podium" | "squad";

/** What the measurement needs of the page; each call gives back its stop. */
export interface FrameClock {
	after: (ms: number, go: () => void) => () => void;
	frame: (go: (time: number) => void) => () => void;
	/** Whether a scene waits for the card instead of drawing this frame. */
	held: () => boolean;
	hidden: () => boolean;
	onHidden: (go: () => void) => () => void;
}

/** A watch of its own: `open` says whether the device still has to be judged,
 * `slow` is told when it is too slow. */
export function frameWatch(
	clock: FrameClock,
	open: () => boolean,
	slow: () => void
): (scene: SceneKind) => void {
	const measured = new Set<SceneKind>();
	/** The scenes of the measurement that runs. */
	const current = new Set<SceneKind>();
	const stops = new Set<() => void>();
	const stop = () => {
		for (const end of stops) {
			end();
		}
		stops.clear();
	};
	const giveUp = () => {
		stop();
		current.clear();
	};
	const measure = () => {
		const gaps: number[] = [];
		let start = 0;
		let last = 0;
		const tick = (time: number) => {
			if (clock.held()) {
				stops.add(clock.frame(tick));
				return;
			}
			if (last) {
				gaps.push(time - last);
			} else {
				start = time;
			}
			last = time;
			if (time - start < SAMPLE_MS || gaps.length < MIN_GAPS) {
				stops.add(clock.frame(tick));
				return;
			}
			for (const scene of current) {
				measured.add(scene);
			}
			giveUp();
			if (isSlowSample(gaps) && open()) {
				slow();
			}
		};
		stops.add(clock.frame(tick));
	};
	return (scene) => {
		if (measured.has(scene) || current.has(scene) || !open()) {
			return;
		}
		// One more scene on the page: start over, with all of them drawn.
		stop();
		current.add(scene);
		// A hidden tab tells nothing: the next scene measures again.
		stops.add(clock.onHidden(giveUp));
		stops.add(
			clock.after(WARM_UP_MS, () => {
				if (clock.hidden()) {
					giveUp();
				} else {
					measure();
				}
			})
		);
	};
}

const PAGE: FrameClock = {
	after: (ms, go) => {
		const timer = window.setTimeout(go, ms);
		return () => window.clearTimeout(timer);
	},
	frame: (go) => {
		const frame = window.requestAnimationFrame(go);
		return () => window.cancelAnimationFrame(frame);
	},
	held: () => stageHeld(),
	hidden: () => document.hidden,
	onHidden: (go) => {
		const listen = () => {
			if (document.hidden) {
				go();
			}
		};
		document.addEventListener("visibilitychange", listen);
		return () => document.removeEventListener("visibilitychange", listen);
	},
};

const watch = frameWatch(
	PAGE,
	() => {
		const now = lowPerfState();
		return !now.on && now.choice === null;
	},
	markSlowFrames
);

/** Call when a 3D scene has drawn what it is there for: the mercs on a stage,
 * not the stage alone. */
export function watchFrameRate(scene: SceneKind): void {
	if (typeof window !== "undefined") {
		watch(scene);
	}
}
