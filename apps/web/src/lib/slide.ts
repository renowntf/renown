// How tabs slide on a phone (tab-pager.ts, tab-mark.ts). Plain sums, so a
// test can hold them.

import type { SwipeStep } from "./touch";

export const SLIDE_MS = 320;

/** A finger at least this fast as it lets go, in px per ms, decides alone. */
const FLICK = 0.3;
/** Past the first or the last tab the page comes this many times less far. */
const GIVE = 4;
/** What stands between two pages, in px, where nothing cuts them off. */
const GAP = 16;

/** Where the page stands for a finger that moved it by `x` px. */
export function slideShown(x: number, beside: boolean): number {
	return beside ? x : x / GIVE;
}

/** Which tab a page let go at `x` px goes to: 1 the next, -1 the one before,
 * 0 back to its own. */
export function slideTo(x: number, speed: number, travel: number): SwipeStep {
	if (x === 0) {
		return 0;
	}
	const step = x < 0 ? 1 : -1;
	// Against the way it came, a flick takes it back.
	const on = -speed * step;
	if (Math.abs(speed) > FLICK) {
		return on > 0 ? step : 0;
	}
	return Math.abs(x) > travel / 2 ? step : 0;
}

/** How far one page is from the next: what cuts them off is as wide as
 * `around`. */
export function slideTravel(page: number, around: number): number {
	return Math.max(page + GAP, around);
}

/** Where a page scrolled by `scrolled` stands once it shows another tab: the
 * row of tabs, `row` px down, is in sight again. */
export function slideTop(scrolled: number, row: number): number {
	return Math.max(0, Math.min(scrolled, row));
}

/** The speed of a finger over its last moments, in px per ms; 0 for one that
 * was still before it let go. */
export function lastSpeed(
	path: readonly { at: number; x: number }[],
	now: number,
	lately: number
): number {
	const last = path.at(-1);
	const first = path.find((spot) => now - spot.at <= lately);
	return last && first && last.at > first.at
		? (last.x - first.x) / (last.at - first.at)
		: 0;
}

/** The same curve as cubic-bezier(0.32, 0.72, 0, 1), which the pages use. */
export function slideEase(part: number): number {
	if (part <= 0 || part >= 1) {
		return Math.min(1, Math.max(0, part));
	}
	const curve = (t: number, a: number, b: number) =>
		3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
	let low = 0;
	let high = 1;
	for (let i = 0; i < 20; i += 1) {
		const t = (low + high) / 2;
		if (curve(t, 0.32, 0) < part) {
			low = t;
		} else {
			high = t;
		}
	}
	return curve((low + high) / 2, 0.72, 1);
}

/** The place and size of a tab in its row, in px. */
export interface TabBox {
	height: number;
	left: number;
	top: number;
	width: number;
}

/** The box `part` of the way from one tab to another, whatever their
 * widths. */
export function boxBetween(from: TabBox, to: TabBox, part: number): TabBox {
	const mix = (a: number, b: number) => a + (b - a) * part;
	return {
		height: mix(from.height, to.height),
		left: mix(from.left, to.left),
		top: mix(from.top, to.top),
		width: mix(from.width, to.width),
	};
}

/** How far a row that scrolls sideways is scrolled with a tab in its middle,
 * or as near as the row goes. */
export function rowScroll(
	tab: Pick<TabBox, "left" | "width">,
	row: { clientWidth: number; scrollWidth: number }
): number {
	const most = Math.max(0, row.scrollWidth - row.clientWidth);
	return Math.min(
		most,
		Math.max(0, tab.left - (row.clientWidth - tab.width) / 2)
	);
}
