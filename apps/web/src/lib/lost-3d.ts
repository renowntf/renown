// What a 3D scene does when the browser takes its WebGL context back: too many
// contexts on the page (Chrome keeps about 16 and drops the oldest), a phone
// that runs out of graphics memory, a driver restart. three.js then draws
// nothing, and a scene that stayed "drawn" would hide its still picture or
// outline behind an empty canvas. So every scene watches its canvas: once the
// context is gone the still shows again, and when the browser gives it back
// the scene is built again on a new canvas, once (REBUILDS): a page that has
// run out of contexts would otherwise lose and rebuild it for ever.
// The loadout's merc has the same rules of its own (merc-stage-run.ts).

import { useCallback, useEffect, useRef } from "react";

import { lowPerfOn } from "./low-perf/store";

const LOST = "webglcontextlost";
const RESTORED = "webglcontextrestored";

/** How many times one scene is built again after its context comes back. */
export const REBUILDS = 1;

export interface Watch3D {
	/** The scene goes away. A canvas whose context is lost is still watched, so
	 * `onBack` can build the scene again. */
	leave: () => void;
	/** Stops watching for good. */
	stop: () => void;
}

/** Watches a scene's canvas: `onLost` once the browser took its context back,
 * then `onBack` once it gave it back. Each is called once at most. */
export function watch3d(
	canvas: EventTarget,
	{ onBack, onLost }: { onBack?: () => void; onLost: () => void }
): Watch3D {
	let lost = false;
	const stop = () => {
		canvas.removeEventListener(LOST, lose);
		canvas.removeEventListener(RESTORED, give);
	};
	function lose(event: Event) {
		// Asks the browser to give the context back when it can.
		event.preventDefault();
		if (!lost) {
			lost = true;
			onLost();
		}
	}
	function give() {
		if (lost) {
			stop();
			onBack?.();
		}
	}
	canvas.addEventListener(LOST, lose);
	canvas.addEventListener(RESTORED, give);
	return {
		leave: () => {
			if (!lost) {
				stop();
			}
		},
		stop,
	};
}

/** watch3d for a component: `again` builds the scene on a new canvas, at most
 * REBUILDS times and never in low performance mode. The function it answers
 * starts watching a canvas, and answers the one for the effect's cleanup. */
export function useWatch3d(): (
	canvas: HTMLCanvasElement,
	onLost: () => void,
	again: () => void
) => () => void {
	const left = useRef(REBUILDS);
	const watch = useRef<Watch3D | null>(null);
	useEffect(() => () => watch.current?.stop(), []);
	return useCallback((canvas, onLost, again) => {
		watch.current?.stop();
		const mine = watch3d(canvas, {
			onBack: () => {
				if (left.current > 0 && !lowPerfOn()) {
					left.current -= 1;
					again();
				}
			},
			onLost,
		});
		watch.current = mine;
		return mine.leave;
	}, []);
}
