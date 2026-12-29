// How wide a page of the backpack is. TF2 draws a page as ten slots across and
// five down, scaled to the screen. On a desktop the backpack fills the window
// (styles/tf2-backpack.css), so the five rows stretch to its height; on a very
// wide window, columns are added so a slot stays about square instead of
// stretching into a long box.

/** Rows on a page, as in TF2. */
export const PACK_ROWS = 5;
/** Columns on a page, as in TF2, and the fewest a page ever has. */
export const PACK_COLS = 10;
/** The gap between slots, in CSS pixels (styles/tf2-backpack.css). */
export const PACK_GAP = 7;

/** The page buttons' row under the grid with the gap above it, in CSS pixels:
 * an 18px label with 10px of padding, and .bp-pages' 16px gap
 * (styles/tf2-backpack.css). */
export const PACK_PAGER_ROOM = 44;

const MAX_COLS = 20;

/** How far from square a slot may go before the columns change: its width over
 * its height. */
const SQUARE_ENOUGH = { max: 1.2, min: 0.88 };

export interface PackRoom {
	/** True when the backpack fills the window's height (desktop, tall enough). */
	fills: boolean;
	/** The grid's inner height, in CSS pixels; 0 before it is laid out. */
	height: number;
	/** The grid's inner width, in CSS pixels; 0 before it is laid out. */
	width: number;
}

/** Columns on a page: ten, or more when the slots would be much wider than
 * tall. The columns on show stay while their slots are square enough: a notice
 * or a sign-in strip that comes or goes over the backpack changes its height
 * by a few percent, and every slot jumped sideways for it (#319). */
export function packColumns(room: PackRoom, shown = 0): number {
	if (!room.fills || room.width <= 0 || room.height <= 0) {
		return PACK_COLS;
	}
	const slot = (room.height - PACK_GAP * (PACK_ROWS - 1)) / PACK_ROWS;
	if (slot <= 0) {
		return PACK_COLS;
	}
	if (shown >= PACK_COLS) {
		const wide = (room.width - PACK_GAP * (shown - 1)) / shown;
		const shape = wide / slot;
		if (shape >= SQUARE_ENOUGH.min && shape <= SQUARE_ENOUGH.max) {
			return shown;
		}
	}
	const fit = Math.floor((room.width + PACK_GAP) / (slot + PACK_GAP));
	return Math.min(MAX_COLS, Math.max(PACK_COLS, fit));
}

/** The room for the grid, read off the whole column of pages (grid and page
 * buttons) with the buttons' row always set aside. The grid alone is no good:
 * it grows when the buttons go, so more columns would put every item on one
 * page, the buttons would go, the slots would grow, fewer columns would fit,
 * the buttons would come back, and the page would flicker between the two. */
export function packRoom(
	pages: { clientHeight: number; clientWidth: number } | null,
	fills: boolean
): PackRoom {
	return {
		fills,
		height: Math.max(0, (pages?.clientHeight ?? 0) - PACK_PAGER_ROOM),
		width: pages?.clientWidth ?? 0,
	};
}
