// Keeps a 3D stage from drawing faster than the graphics card can follow. A
// card that needs a quarter of a second for a picture falls further behind
// with every one the page hands it, and a tap waits behind them all. So on a
// slow card the next picture waits until the last is done, and then as long
// again: the page answers taps in between. A card that keeps up draws every
// frame, as before.

import { markDrawing } from "./gpu-queue";

/** A card that takes longer than this for one picture is a slow one: well over
 * the frame or two that any phone's card shows its pictures late. */
export const SLOW_MS = 100;
/** A stage that asked for no picture this long is not waiting for one. */
const HOLD_MS = 1000;

/** When each stage was last told to wait; gone once it may draw. */
const waiting = new Map<object, number>();

/** Whether a stage is held back now, so the page's own frames say nothing
 * about how well it draws (low-perf/frame-watch). */
export function stageHeld(now = performance.now()): boolean {
	for (const [stage, at] of waiting) {
		if (now - at > HOLD_MS) {
			waiting.delete(stage);
		}
	}
	return waiting.size > 0;
}

export interface StagePace {
	/** Right after a picture was drawn. */
	drawn: () => void;
	/** Whether the next picture may be drawn now. */
	free: () => boolean;
}

/** The pace of one stage. `mark` marks what was drawn so far on the card
 * (gpu-queue's markDrawing). */
export function paceOf(
	mark: () => () => boolean,
	clock: () => number = () => performance.now()
): StagePace {
	const stage = {};
	let finished: (() => boolean) | null = null;
	let sent = 0;
	let restUntil = 0;
	// Slow until the first picture shows otherwise.
	let slow = true;
	const free = (now: number) => {
		if (finished?.()) {
			finished = null;
			const took = now - sent;
			slow = took > SLOW_MS;
			restUntil = slow ? now + took : 0;
		}
		// A quick card may be a frame or two behind: that is no reason to wait.
		return finished ? !slow && now - sent <= SLOW_MS : now >= restUntil;
	};
	return {
		drawn() {
			if (!finished) {
				finished = mark();
				sent = clock();
			}
		},
		free() {
			const now = clock();
			const may = free(now);
			if (may) {
				waiting.delete(stage);
			} else {
				waiting.set(stage, now);
			}
			return may;
		},
	};
}

/** The pace of a stage that draws with `gl`. WebGL 1 cannot ask the card:
 * there it draws every frame. */
export function stagePace(
	gl: WebGLRenderingContext | WebGL2RenderingContext
): StagePace {
	return "fenceSync" in gl
		? paceOf(() => markDrawing(gl))
		: { drawn: () => undefined, free: () => true };
}
