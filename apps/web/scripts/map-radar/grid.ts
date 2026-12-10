// The cells and floors of the radar bake (bake.ts): the map from above cut
// into square cells, each keeping the floors a merc stands on there.

import {
	heightAt,
	heightsOver,
	type Triangle,
	touchesSquare,
	triangleAt,
	weights,
} from "./triangles";

/** Map triangles in HU: 9 numbers each (three corners, x y z). */
export interface RadarWorld {
	count: number;
	triangles: Float32Array;
}

/** Floors kept per cell, lowest first. */
export const LAYERS = 8;
/** Floors closer than this in one cell are the same floor. */
const SAME_FLOOR = 8;
/** A surface a merc stands on: its normal at least this upright. */
const WALKABLE = 0.7;
/** Room a crouching merc needs above the floor. */
export const HEAD = 62;
/** What a merc walks up without a jump. */
export const STEP = 18;

export interface Grid {
	cell: number;
	columns: number;
	rows: number;
	x0: number;
	y0: number;
}

/** The cells (column, row) a triangle's box from above covers. */
export function cellRange(
	tri: Triangle,
	grid: Grid
): [number, number, number, number] {
	const xs = [tri.ax, tri.bx, tri.cx];
	const ys = [tri.ay, tri.by, tri.cy];
	const c0 = Math.max(0, Math.floor((Math.min(...xs) - grid.x0) / grid.cell));
	const c1 = Math.min(
		grid.columns - 1,
		Math.floor((Math.max(...xs) - grid.x0) / grid.cell)
	);
	const r0 = Math.max(0, Math.floor((grid.y0 - Math.max(...ys)) / grid.cell));
	const r1 = Math.min(
		grid.rows - 1,
		Math.floor((grid.y0 - Math.min(...ys)) / grid.cell)
	);
	return [c0, c1, r0, r1];
}

export interface Floors {
	/** 1 where something stands between knees and head on that floor. */
	blocked: Uint8Array;
	count: Uint8Array;
	/** LAYERS heights per cell, the first `count` used, lowest first. */
	heights: Float32Array;
}

function addFloor(floors: Floors, cell: number, z: number): void {
	const base = cell * LAYERS;
	const count = floors.count[cell] as number;
	for (let k = 0; k < count; k += 1) {
		const h = floors.heights[base + k] as number;
		if (Math.abs(h - z) < SAME_FLOOR) {
			floors.heights[base + k] = Math.max(h, z);
			return;
		}
	}
	if (count === LAYERS) {
		// Full: the lowest floor goes, it is the one least likely shown.
		floors.heights.copyWithin(base, base + 1, base + LAYERS);
		floors.heights[base + LAYERS - 1] = z;
	} else {
		floors.heights[base + count] = z;
		floors.count[cell] = count + 1;
	}
	floors.heights.subarray(base, base + (floors.count[cell] as number)).sort();
}

export function findFloors(world: RadarWorld, grid: Grid): Floors {
	const cells = grid.columns * grid.rows;
	const floors: Floors = {
		blocked: new Uint8Array(cells * LAYERS),
		count: new Uint8Array(cells),
		heights: new Float32Array(cells * LAYERS),
	};
	for (let i = 0; i < world.count; i += 1) {
		const tri = triangleAt(world.triangles, i);
		if (!tri || Math.abs(tri.up) < WALKABLE) {
			continue;
		}
		const [c0, c1, r0, r1] = cellRange(tri, grid);
		for (let r = r0; r <= r1; r += 1) {
			const y = grid.y0 - (r + 0.5) * grid.cell;
			for (let c = c0; c <= c1; c += 1) {
				const x = grid.x0 + (c + 0.5) * grid.cell;
				const at = weights(tri, x, y);
				if (at) {
					addFloor(floors, r * grid.columns + c, heightAt(tri, ...at));
				}
			}
		}
	}
	return floors;
}

/** Marks the floors of a cell that something from `lo` to `hi` stands on
 * between a merc's knees and head. */
export function blockBetween(
	floors: Floors,
	cell: number,
	lo: number,
	hi: number
): void {
	for (let k = 0; k < (floors.count[cell] as number); k += 1) {
		const h = floors.heights[cell * LAYERS + k] as number;
		if (lo < h + HEAD && hi > h + STEP) {
			floors.blocked[cell * LAYERS + k] = 1;
		}
	}
}

/** Marks each floor with something between a merc's knees and head. */
export function markBlocked(
	world: RadarWorld,
	grid: Grid,
	floors: Floors
): void {
	for (let i = 0; i < world.count; i += 1) {
		const tri = triangleAt(world.triangles, i);
		if (!tri) {
			continue;
		}
		const [c0, c1, r0, r1] = cellRange(tri, grid);
		for (let r = r0; r <= r1; r += 1) {
			const minY = grid.y0 - (r + 1) * grid.cell;
			for (let c = c0; c <= c1; c += 1) {
				const cell = r * grid.columns + c;
				const minX = grid.x0 + c * grid.cell;
				if (floors.count[cell] && touchesSquare(tri, minX, minY, grid.cell)) {
					blockBetween(
						floors,
						cell,
						...heightsOver(tri, minX, minY, grid.cell)
					);
				}
			}
		}
	}
}
