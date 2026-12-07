// The rules of the phone order dock (order-dock.tsx), kept free of the
// browser so they are tested on their own: when a swipe down closes the open
// sheet, and where Tab goes inside it.

/** The phone width of the site (styles/lobby-dock.css and the other
 *  narrow layouts): at or under it the order sheet is a dock. */
export const DOCK_MEDIA = "(max-width: 760px)";

/** A swipe must travel this far down, in pixels, to close the sheet. */
export const SWIPE_CLOSE_PX = 64;
/** And be mostly downward: this many times its sideways travel. */
export const SWIPE_STEEPNESS = 1.5;
/** A slower drag is a scroll or a read, not a swipe. */
export const SWIPE_MAX_MS = 900;

export interface Swipe {
	/** Sideways travel, in pixels. */
	dx: number;
	/** Downward travel, in pixels (up is negative). */
	dy: number;
	/** How long the finger was down. */
	ms: number;
	/** The sheet's scroll offset when the finger landed: a swipe only closes
	 *  a sheet that was scrolled to its top, so scrolling back up never does. */
	startScrollTop: number;
}

/** Whether a finished touch closes the open sheet. */
export function swipeCloses(swipe: Swipe): boolean {
	return (
		swipe.startScrollTop <= 0 &&
		swipe.dy >= SWIPE_CLOSE_PX &&
		swipe.dy >= Math.abs(swipe.dx) * SWIPE_STEEPNESS &&
		swipe.ms <= SWIPE_MAX_MS
	);
}

/**
 * Where Tab moves focus inside the open sheet, which holds it like a dialog:
 * past the last control back to the first, before the first to the last.
 * Null lets the browser move it as usual.
 * @param count how many controls the sheet has
 * @param current the focused control's place among them, -1 for none of them
 */
export function trappedFocus(
	count: number,
	current: number,
	backwards: boolean
): number | null {
	if (count === 0) {
		return null;
	}
	if (current === -1) {
		return backwards ? count - 1 : 0;
	}
	if (backwards && current === 0) {
		return count - 1;
	}
	if (!backwards && current === count - 1) {
		return 0;
	}
	return null;
}

/** What can take focus inside the sheet, in tab order. */
export const FOCUSABLE =
	'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
