// What a finger on a phone means (touch-watch.ts). Plain sums, so a test can
// hold them.

/** A swipe sideways goes at least this far, in px, and is over in this time. */
const SWIPE_FAR = 70;
const SWIPE_MS = 700;
/** It is clearly sideways: this many times as far across as up or down. */
const SWIPE_FLAT = 2;
/** The phone's own Back swipe starts this close to an edge, in px. */
const EDGE = 24;

/** How far the finger drags what it pulls: the mark comes half as far. */
const PULL_DRAG = 0.5;
/** The mark goes no further down than this, and from `PULL_READY` on letting
 * go loads again. */
const PULL_MAX = 84;
export const PULL_READY = 60;

/** One to the next or the previous of a row; 0 is no swipe. */
export type SwipeStep = -1 | 0 | 1;

/** What a finger did that moved by (dx, dy) px in `ms`: to the left brings
 * the next one, as turning a page does. */
export function swipeStep(dx: number, dy: number, ms: number): SwipeStep {
	const far = Math.abs(dx);
	if (ms > SWIPE_MS || far < SWIPE_FAR || far < SWIPE_FLAT * Math.abs(dy)) {
		return 0;
	}
	return dx < 0 ? 1 : -1;
}

/** Whether a swipe that starts at `x` may be the phone's own. */
export function atEdge(x: number, width: number): boolean {
	return x < EDGE || x > width - EDGE;
}

/** How far down the mark stands for a finger `dy` px down. */
export function pullShown(dy: number): number {
	return Math.min(PULL_MAX, Math.max(0, dy * PULL_DRAG));
}

/** The place in a row of `count` a step away from `at`; null is past an end,
 * or a row with none open. */
export function besideOf(
	at: number,
	step: SwipeStep,
	count: number
): number | null {
	const to = at + step;
	return at < 0 || step === 0 || to < 0 || to >= count ? null : to;
}
