// The radar picture of a map (map-radar.ts): the map seen from straight
// above, cut into square cells of a few Hammer units (HU, Source's units: z
// up). Each cell keeps the floors a merc can stand on there, one above the
// other (a bridge over a road is two). A cell's floor is walkable when
// nothing sits between a merc's knees and head on it. From the places the
// map's own cameras look at, a fill walks to every floor a merc gets to:
// a step or a jump up, any drop down, never through a wall. The picture
// shows, for each cell, the highest floor reached, shaded by its height;
// floors nobody reaches (roofs, closed rooms) are drawn as buildings.

import { type ClipBrush, markClips } from "./clips";
import {
	type Floors,
	findFloors,
	type Grid,
	LAYERS,
	markBlocked,
	type RadarWorld,
	STEP,
} from "./grid";

export type { ClipBrush } from "./clips";
export type { RadarWorld } from "./grid";

export type Point = readonly [number, number, number];

/** What one cell of the picture shows. */
export const CELL_VOID = 0;
export const CELL_BUILDING = 1;
export const CELL_EDGE = 2;
export const CELL_LEDGE = 3;
/** The first floor shade; FLOOR_SHADES of them, low to high. */
export const CELL_FLOOR = 4;
export const FLOOR_SHADES = 14;

export interface RadarBake {
	/** HU per cell. */
	cell: number;
	/** One value per cell, rows from the top (largest y) down. */
	cells: Uint8Array;
	height: number;
	/** Cells reached by the fill. */
	reached: number;
	width: number;
	/** The HU x of the picture's left edge and y of its top edge. */
	x0: number;
	y0: number;
}

/** What a jump gets onto. */
const JUMP = 56;
/** The longest drop the fill takes: deeper is a pit a merc dies in. */
const DROP = 320;
/** A drop this high between neighbours is a ledge line on the picture. */
const LEDGE = 40;
/** Cells kept around what was reached. */
const MARGIN = 6;
/** A patch of floor apart from the rest smaller than this part of the
 * largest is left out. */
const SPECK = 0.03;
/** How thick, in cells, the walls around the walked floors are drawn. */
const WALL = 2;

/** A part of a map from above, in HU. */
export interface Region {
	maxX: number;
	maxY: number;
	minX: number;
	minY: number;
}

function gridFor(world: RadarWorld, cell: number, region?: Region): Grid {
	let minX = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	const t = world.triangles;
	for (let i = 0; i < world.count * 9; i += 3) {
		const x = t[i] as number;
		const y = t[i + 1] as number;
		minX = Math.min(minX, x);
		maxX = Math.max(maxX, x);
		minY = Math.min(minY, y);
		maxY = Math.max(maxY, y);
	}
	if (region) {
		minX = Math.max(minX, region.minX);
		maxX = Math.min(maxX, region.maxX);
		minY = Math.max(minY, region.minY);
		maxY = Math.min(maxY, region.maxY);
	}
	const x0 = Math.floor(minX / cell) * cell;
	const y0 = Math.ceil(maxY / cell) * cell;
	return {
		cell,
		columns: Math.ceil((maxX - x0) / cell) + 1,
		rows: Math.ceil((y0 - minY) / cell) + 1,
		x0,
		y0,
	};
}

/** The cell size that keeps the longer side of a region (or the whole
 * map) near `pixels`, and never under `least` HU. */
export function cellFor(
	world: RadarWorld,
	pixels: number,
	least: number,
	region?: Region
): number {
	const grid = gridFor(world, 1, region);
	return Math.max(least, Math.ceil(Math.max(grid.columns, grid.rows) / pixels));
}

/** The part of the map a bake shows. */
export function regionOf(bake: RadarBake): Region {
	return {
		maxX: bake.x0 + bake.width * bake.cell,
		maxY: bake.y0,
		minX: bake.x0,
		minY: bake.y0 - bake.height * bake.cell,
	};
}

/** The cells in the square ring `ring` cells out from (c, r). */
function* ringAround(
	grid: Grid,
	c: number,
	r: number,
	ring: number
): Generator<number> {
	for (let dr = -ring; dr <= ring; dr += 1) {
		for (let dc = -ring; dc <= ring; dc += 1) {
			const cc = c + dc;
			const rr = r + dr;
			const onRing = Math.max(Math.abs(dr), Math.abs(dc)) === ring;
			if (onRing && cc >= 0 && rr >= 0 && cc < grid.columns && rr < grid.rows) {
				yield rr * grid.columns + cc;
			}
		}
	}
}

/** The four cells next to one, inside the grid. */
function* besides(grid: Grid, cell: number): Generator<number> {
	const c = cell % grid.columns;
	if (c + 1 < grid.columns) {
		yield cell + 1;
	}
	if (c > 0) {
		yield cell - 1;
	}
	if (cell + grid.columns < grid.columns * grid.rows) {
		yield cell + grid.columns;
	}
	if (cell >= grid.columns) {
		yield cell - grid.columns;
	}
}

/** The highest open floor of a cell a merc at height z gets onto, or -1. */
function standable(floors: Floors, cell: number, z: number): number {
	for (let k = (floors.count[cell] as number) - 1; k >= 0; k -= 1) {
		const node = cell * LAYERS + k;
		if ((floors.heights[node] as number) <= z + JUMP && !floors.blocked[node]) {
			return node;
		}
	}
	return -1;
}

/** The node of the floor a merc at a point stands on, searching nearby
 * cells when that one is blocked, or -1. */
function nodeNear(grid: Grid, floors: Floors, point: Point): number {
	const c = Math.floor((point[0] - grid.x0) / grid.cell);
	const r = Math.floor((grid.y0 - point[1]) / grid.cell);
	for (let ring = 0; ring <= 12; ring += 1) {
		for (const cell of ringAround(grid, c, r, ring)) {
			const node = standable(floors, cell, point[2]);
			if (node >= 0) {
				return node;
			}
		}
	}
	return -1;
}

/** The floors of a neighbour cell a merc at height `h` gets onto: any a
 * jump reaches above, and the first one below (where a drop lands). */
function* reachable(
	floors: Floors,
	cell: number,
	h: number
): Generator<number> {
	const base = cell * LAYERS;
	const count = floors.count[cell] as number;
	let landing = -1;
	for (let k = 0; k < count; k += 1) {
		const z = floors.heights[base + k] as number;
		if (z <= h + STEP) {
			landing = k;
		} else if (z <= h + JUMP && !floors.blocked[base + k]) {
			yield base + k;
		}
	}
	if (
		landing >= 0 &&
		!floors.blocked[base + landing] &&
		(floors.heights[base + landing] as number) >= h - DROP
	) {
		yield base + landing;
	}
}

/** A breadth first walk from `starts` over what `next` gives; returns how
 * many were reached, all marked in `seen`. */
function walk(
	starts: Iterable<number>,
	seen: { [index: number]: number },
	mark: number,
	next: (node: number) => Iterable<number>
): number {
	const queue: number[] = [];
	for (const start of starts) {
		if (start >= 0 && seen[start] !== mark) {
			seen[start] = mark;
			queue.push(start);
		}
	}
	// The queue grows as it is walked: for...of reads its length each step.
	for (const at of queue) {
		for (const node of next(at)) {
			if (seen[node] !== mark) {
				seen[node] = mark;
				queue.push(node);
			}
		}
	}
	return queue.length;
}

function fill(grid: Grid, floors: Floors, seeds: readonly Point[]): Uint8Array {
	const reached = new Uint8Array(floors.blocked.length);
	walk(
		seeds.map((seed) => nodeNear(grid, floors, seed)),
		reached,
		1,
		function* (node) {
			const cell = Math.floor(node / LAYERS);
			const h = floors.heights[node] as number;
			for (const beside of besides(grid, cell)) {
				yield* reachable(floors, beside, h);
			}
		}
	);
	return reached;
}

/** The height shown in each cell: its highest floor reached, else NaN. */
function shownHeights(floors: Floors, reached: Uint8Array): Float32Array {
	const shown = new Float32Array(floors.count.length).fill(Number.NaN);
	for (let i = 0; i < shown.length; i += 1) {
		for (let k = (floors.count[i] as number) - 1; k >= 0; k -= 1) {
			if (reached[i * LAYERS + k]) {
				shown[i] = floors.heights[i * LAYERS + k] as number;
				break;
			}
		}
	}
	return shown;
}

/** Clears the patches of floor that stand apart from the play space and are
 * a small part of it: a seed that landed on a roof, a ledge seen through a
 * window. */
function dropSpecks(shown: Float32Array, grid: Grid): void {
	const label = new Int32Array(shown.length).fill(-1);
	const sizes: number[] = [];
	for (let start = 0; start < shown.length; start += 1) {
		if (!Number.isNaN(shown[start] as number) && (label[start] as number) < 0) {
			const id = sizes.length;
			sizes.push(
				walk([start], label, id, (i) =>
					[...besides(grid, i)].filter((n) => !Number.isNaN(shown[n] as number))
				)
			);
		}
	}
	const keep = sizes.reduce((most, size) => Math.max(most, size), 0) * SPECK;
	for (let i = 0; i < shown.length; i += 1) {
		const id = label[i] as number;
		if (id >= 0 && (sizes[id] as number) < keep) {
			shown[i] = Number.NaN;
		}
	}
}

/** The box of shown cells, MARGIN wider, and the heights shown. */
function extentOf(shown: Float32Array, grid: Grid) {
	const heights: number[] = [];
	let minC = grid.columns;
	let maxC = -1;
	let minR = grid.rows;
	let maxR = -1;
	for (let i = 0; i < shown.length; i += 1) {
		const h = shown[i] as number;
		if (!Number.isNaN(h)) {
			heights.push(h);
			const c = i % grid.columns;
			const r = Math.floor(i / grid.columns);
			minC = Math.min(minC, c);
			maxC = Math.max(maxC, c);
			minR = Math.min(minR, r);
			maxR = Math.max(maxR, r);
		}
	}
	if (heights.length === 0) {
		throw new Error("The fill reached no floor: check the seeds");
	}
	heights.sort((a, b) => a - b);
	return {
		heights,
		maxC: Math.min(grid.columns - 1, maxC + MARGIN),
		maxR: Math.min(grid.rows - 1, maxR + MARGIN),
		minC: Math.max(0, minC - MARGIN),
		minR: Math.max(0, minR - MARGIN),
	};
}

/** What one cell of the picture shows, from the heights shown around it. */
function paintCell(
	shownAt: (c: number, r: number) => number,
	shade: (h: number) => number,
	c: number,
	r: number
): number {
	const h = shownAt(c, r);
	if (Number.isNaN(h)) {
		// Walls: what is not walked on, next to what is.
		for (let dr = -WALL; dr <= WALL; dr += 1) {
			for (let dc = -WALL; dc <= WALL; dc += 1) {
				if (!Number.isNaN(shownAt(c + dc, r + dr))) {
					return CELL_BUILDING;
				}
			}
		}
		return CELL_VOID;
	}
	const around = [
		shownAt(c + 1, r),
		shownAt(c - 1, r),
		shownAt(c, r + 1),
		shownAt(c, r - 1),
	];
	if (around.some((n) => Number.isNaN(n))) {
		return CELL_EDGE;
	}
	return around.some((n) => h - n > LEDGE) ? CELL_LEDGE : shade(h);
}

/** The highest floor a merc gets to in each cell of a part of the map (in
 * HU), else NaN, rows from the top (largest y) down: what the radar
 * picture shades, and what the map's overview cuts the roofs above
 * (scripts/map-overview.ts). */
export interface FloorHeights extends Grid {
	heights: Float32Array;
}

export function floorHeights(
	world: RadarWorld,
	seeds: readonly Point[],
	cell: number,
	clips: readonly ClipBrush[] = [],
	region?: Region
): FloorHeights {
	const grid = gridFor(world, cell, region);
	const floors = findFloors(world, grid);
	markBlocked(world, grid, floors);
	markClips(clips, grid, floors);
	const heights = shownHeights(floors, fill(grid, floors, seeds));
	dropSpecks(heights, grid);
	return { ...grid, heights };
}

/** Bakes the radar picture of a map from its triangles and the points the
 * fill starts from (where the map's cameras look). */
export function bakeRadar(
	world: RadarWorld,
	seeds: readonly Point[],
	cell: number,
	clips: readonly ClipBrush[] = [],
	region?: Region
): RadarBake {
	const { heights: shown, ...grid } = floorHeights(
		world,
		seeds,
		cell,
		clips,
		region
	);
	const { heights, maxC, maxR, minC, minR } = extentOf(shown, grid);
	const low = heights[Math.floor(heights.length * 0.03)] as number;
	const high = heights[Math.floor(heights.length * 0.97)] as number;
	const shade = (h: number) =>
		CELL_FLOOR +
		Math.round(
			Math.min(1, Math.max(0, (h - low) / Math.max(1, high - low))) *
				(FLOOR_SHADES - 1)
		);
	const shownAt = (c: number, r: number) =>
		c < 0 || r < 0 || c >= grid.columns || r >= grid.rows
			? Number.NaN
			: (shown[r * grid.columns + c] as number);
	const width = maxC - minC + 1;
	const height = maxR - minR + 1;
	const out = new Uint8Array(width * height);
	for (let r = minR; r <= maxR; r += 1) {
		for (let c = minC; c <= maxC; c += 1) {
			out[(r - minR) * width + (c - minC)] = paintCell(shownAt, shade, c, r);
		}
	}
	return {
		cell,
		cells: out,
		height,
		reached: heights.length,
		width,
		x0: grid.x0 + minC * cell,
		y0: grid.y0 - minR * cell,
	};
}
