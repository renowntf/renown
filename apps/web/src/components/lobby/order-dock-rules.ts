// The rules of the phone order dock (order-dock.tsx), kept free of the
// browser so they are tested on their own: what the ticket's top line says,
// when a swipe down closes the open sheet, and where Tab goes inside it.

import type { PartyQueue } from "@renown/game-data";

import { type QueueTicketLine, queueTicketLine } from "../queue-lines";

/** The phone width of the site (styles/lobby-dock.css and the other
 *  narrow layouts): at or under it the order sheet is a dock. */
export const DOCK_MEDIA = "(max-width: 760px)";

/** The ticket's top line, over the mission: the queue while the party is
 *  in one, else the playlist name, else nothing (the mission line names the
 *  playlist itself). */
export type DockTicketTop =
	| { kind: "queue"; line: QueueTicketLine }
	| { kind: "list"; text: string }
	| null;

/**
 * What the closed ticket shows over the mission. A running queue takes the
 * playlist name's place, so its clock stays in sight with the sheet closed;
 * the mission line under it does not change.
 * @param queue the party's queue, null when it is in none
 * @param list the playlist over the mission, null when there is none
 * @param now the page's clock, in milliseconds
 */
export function dockTicketTop(
	queue: PartyQueue | null,
	list: string | null,
	now: number
): DockTicketTop {
	if (queue) {
		return { kind: "queue", line: queueTicketLine(queue, now) };
	}
	return list ? { kind: "list", text: list } : null;
}

/** One place of a clock on the ticket: a digit stands in a cell as wide as
 *  the widest digit, since the Renown faces have no tabular figures. `place`
 *  counts from the right, so a cell keeps its key when the clock grows. */
export interface ClockCell {
	char: string;
	digit: boolean;
	place: number;
}

export function clockCells(clock: string): readonly ClockCell[] {
	const chars = [...clock];
	return chars.map((char, index) => ({
		char,
		digit: char >= "0" && char <= "9",
		place: chars.length - index,
	}));
}

/** A swipe must travel this far down, in pixels, to close the sheet. */
export const SWIPE_CLOSE_PX = 64;
/** And be mostly downward: this many times its sideways travel. */
export const SWIPE_STEEPNESS = 1.5;

export interface Swipe {
	/** Sideways travel, in pixels. */
	dx: number;
	/** Downward travel, in pixels (up is negative). */
	dy: number;
	/** The sheet's scroll offset when the finger landed (swipeStartScroll):
	 *  a swipe in the sheet only closes it from its top, so scrolling back up
	 *  never does. */
	startScrollTop: number;
}

/** The scroll offset a swipe starts from. A finger on the bar, the sheet's
 *  handle, is outside the scrolled text, so a pull there closes the sheet
 *  however far its text was scrolled; a finger in the text starts from the
 *  text's own offset. */
export function swipeStartScroll(
	sheetScrollTop: number,
	landedInSheet: boolean
): number {
	return landedInSheet ? sheetScrollTop : 0;
}

/** Whether a finished touch closes the open sheet: a pull down past
 *  SWIPE_CLOSE_PX from the sheet's top, at any speed, as a bottom sheet
 *  closes; a short or sideways drag leaves it open. */
export function swipeCloses(swipe: Swipe): boolean {
	return (
		swipe.startScrollTop <= 0 &&
		swipe.dy >= SWIPE_CLOSE_PX &&
		swipe.dy >= Math.abs(swipe.dx) * SWIPE_STEEPNESS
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
