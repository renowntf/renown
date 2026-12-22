// How many tiles a page of the Mann Co. Store's shelf holds. On a desktop the
// shelf runs to the window's edges and, when the window is tall enough, to its
// bottom too (styles/views/mann-co-frame.css), so the count follows the room
// the panel really has instead of a fixed five by three.

/** The narrowest a tile gets, in CSS pixels. */
export const TILE_WIDTH = 188;
/** The shortest a tile gets: its picture, a two-line name and its price. */
export const TILE_HEIGHT = 176;
/** Two rows are better than one tall one: a tile may be this short for them. */
export const PAIR_HEIGHT = 150;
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

/** The slot an item's picture is drawn in, before zoom (locker/item-art.css). */
const ART_BOX = 64;
/** The part of its card an item's picture fills. */
const ART_SHARE = 0.6;
/** What a tile needs beside the picture: its padding, two lines of name and the price. */
const TILE_WORDS = 85;
/** The sides of a tile's padding together. */
const TILE_SIDES = 20;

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
	return { cols, rows: rowsOf(room) };
}

function rowsOf(room: ShelfRoom): number {
	if (!(room.fills && room.height > 0)) {
		return 3;
	}
	const rows = Math.floor(
		(room.height + SHELF_GAP) / (TILE_HEIGHT + SHELF_GAP)
	);
	if (rows < 2 && room.height >= PAIR_HEIGHT * 2 + SHELF_GAP) {
		return 2;
	}
	return clamp(rows, 1, MAX_ROWS);
}

/**
 * How far an item's picture is zoomed (--mc-zoom) so it fills about 60 percent
 * of its tile, and never more than the room above the name. The item window
 * and Saxton's picks keep the same share in styles/views/mann-co.css.
 */
export function artZoom(room: ShelfRoom, fit: ShelfFit): number | null {
	if (room.width <= 0) {
		return null;
	}
	const gap = room.screen === "desktop" ? SHELF_GAP : 12;
	const width = (room.width - gap * (fit.cols - 1)) / fit.cols;
	let size = Math.min(width * ART_SHARE, width - TILE_SIDES);
	if (room.fills && room.height > 0) {
		const height = (room.height - gap * (fit.rows - 1)) / fit.rows;
		size = Math.min(size, height - TILE_WORDS);
	}
	return Math.round(clamp(size / ART_BOX, 0.9, 3.2) * 20) / 20;
}

function clamp(value: number, low: number, high: number): number {
	return Math.min(high, Math.max(low, value));
}
