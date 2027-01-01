// The loop of a 3D stage that draws 30 pictures a second. Asking the browser
// for every screen frame in between wakes the whole page each time: it works
// out the styles of every snowflake again for a picture that is not due
// (renowntf/renown#322). So after each picture the loop rests, and asks for a
// frame again just before the next picture is due.

/** From the start of one picture to the next ask. Under the 33 ms between two
 * pictures, with time to spare for the last 60 Hz frame before the next one. */
export const REST_MS = 24;

/** The page's frames and timers, or a test's. Each answers its own stop. */
export interface LoopClock {
	after: (ms: number, go: () => void) => () => void;
	frame: (go: () => void) => () => void;
	now: () => number;
}

const PAGE: LoopClock = {
	after: (ms, go) => {
		const timer = window.setTimeout(go, ms);
		return () => window.clearTimeout(timer);
	},
	frame: (go) => {
		const frame = window.requestAnimationFrame(go);
		return () => window.cancelAnimationFrame(frame);
	},
	now: () => performance.now(),
};

/** Runs `step` until stopped. It answers whether the loop may rest: if not,
 * the picture is due, or a hand moves the model and every frame counts, and
 * the very next frame asks it again. */
export function stageLoop(step: () => boolean, clock: LoopClock = PAGE) {
	let on = false;
	let cancel: (() => void) | null = null;
	const ask = () => {
		cancel = clock.frame(() => {
			const began = clock.now();
			const mayRest = step();
			// The step may have stopped the loop.
			if (!on) {
				return;
			}
			const rest = mayRest ? REST_MS - (clock.now() - began) : 0;
			if (rest > 0) {
				cancel = clock.after(rest, ask);
			} else {
				ask();
			}
		});
	};
	return {
		start() {
			if (!on) {
				on = true;
				ask();
			}
		},
		stop() {
			on = false;
			cancel?.();
			cancel = null;
		},
	};
}
