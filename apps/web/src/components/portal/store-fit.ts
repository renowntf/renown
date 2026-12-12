// How many tiles a page of the Mann Co. Store's shelf holds. On a desktop the
// shelf runs to the window's edges and, when the window is tall enough, to its
// bottom too (styles/views/mann-co-frame.css), so the count follows the room
// the panel really has instead of a fixed five by three.

/** The narrowest a tile gets, in CSS pixels. */
export const TILE_WIDTH = 188;
/** The shortest a tile gets: its picture, a two-line name and its price. */
export const TILE_HEIGHT = 176;
/** The gap between tiles on a desktop shelf (styles/views/mann-co-items.css). */
export const SHELF_GAP = 16;

const MAX_COLS = 14;
const MAX_ROWS = 8;

export interface ShelfRoom {
	/** True when the shelf fills the window's height (desktop, tall enough). */
	fills: boolean;
	/** The panel of tiles' inner height, in CSS pixels; 0 before it is laid out. */
	height: number;
	screen: "phone" | "tablet" | "desktop";
	/** The panel of tiles' inner width, in CSS pixels; 0 before it is laid out. */
	width: number;
}

export interface ShelfFit {
	cols: number;
	rows: number;
}

/** Tiles across and down a page holds: fixed on a phone or tablet, counted
 * from the room on a desktop. */
export function shelfFit(room: ShelfRoom): ShelfFit {
	if (room.screen === "phone") {
		return { cols: 2, rows: 4 };
	}
	if (room.screen === "tablet") {
		return { cols: 4, rows: 3 };
	}
	const cols =
		room.width > 0
			? clamp(
					Math.floor((room.width + SHELF_GAP) / (TILE_WIDTH + SHELF_GAP)),
					3,
					MAX_COLS
				)
			: 5;
	const rows =
		room.fills && room.height > 0
			? clamp(
					Math.floor((room.height + SHELF_GAP) / (TILE_HEIGHT + SHELF_GAP)),
					1,
					MAX_ROWS
				)
			: 3;
	return { cols, rows };
}

function clamp(value: number, low: number, high: number): number {
	return Math.min(high, Math.max(low, value));
}
