// The radar picture of a map (map-radar.ts): the map seen from straight
// above, cut into square cells of a few Hammer units (HU, Source's units: z
// up). Each cell keeps the floors a merc can stand on there, one above the
// other (a bridge over a road is two). A cell's floor is walkable when
// nothing sits between a merc's knees and head on it. From the places the
// map's own cameras look at, a fill walks to every floor a merc gets to
// (reach.ts): a step or a jump up, any drop down, never through a wall. The
// picture shows, for each cell, the highest floor reached, shaded by its
// height; floors nobody reaches (roofs, closed rooms) are drawn as buildings.
//
// A map with a nav mesh (nav.ts) says itself where it is played: the fill
// then starts on the nav areas instead, and floors far from every one of
// them (the ground past a cliff, a roof a seed landed on) are left out.
//
// The map's spawn points are always starts, mesh or no mesh: robots only
// drop out of their spawn room, so no fill from outside gets into it, and
// many a mesh leaves it out.

import { type ClipBrush, markClips } from "./clips";
import {
	type Floors,
	findFloors,
	type Grid,
	LAYERS,
	markBlocked,
	type RadarWorld,
} from "./grid";
import { type NavArea, navCells } from "./nav";
import { besides, cellsAround, type Point, reachedFloors, walk } from "./reach";

export type { ClipBrush } from "./clips";
export type { RadarWorld } from "./grid";
export type { NavArea } from "./nav";
export type { Point } from "./reach";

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

/** A drop this high between neighbours is a ledge line on the picture. */
const LEDGE = 40;
/** How much is kept around what was reached, in HU: the map's overview
 * shows the surroundings fade out over it (map-overview/finish.ts). */
const MARGIN_HU = 104;
/** A patch of floor apart from the rest smaller than this part of the
 * largest is left out. */
const SPECK = 0.03;
/** How far from a spawn point its floors are kept, as the walk goes, in HU:
 * the spawn room and the way out of it. */
const NEAR_SPAWN = 768;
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

/** For each patch of floor, by its number in `label`, whether it lies further
 * from every one of the `main` patches than that one is long, sideways or up
 * or down. A map has more than one: its stages, or the arena a boss takes
 * the mercs to, which can be larger than the map itself (Doomsday). */
function farOff(
	label: Int32Array,
	main: readonly number[],
	grid: Grid,
	shown: Float32Array
): boolean[] {
	/** Each patch's box in cells: columns, rows and height. */
	const boxes: { high: number[]; low: number[] }[] = [];
	for (let i = 0; i < label.length; i += 1) {
		const id = label[i] as number;
		if (id >= 0) {
			const at = [
				i % grid.columns,
				Math.floor(i / grid.columns),
				(shown[i] as number) / grid.cell,
			];
			const box = boxes[id] ?? { high: at, low: at };
			boxes[id] = {
				high: box.high.map((most, k) => Math.max(most, at[k] as number)),
				low: box.low.map((least, k) => Math.min(least, at[k] as number)),
			};
		}
	}
	return boxes.map((box) =>
		main.every((id) => {
			const { high, low } = boxes[id] as (typeof boxes)[number];
			const long = Math.max(
				...high.map((most, k) => most - (low[k] as number))
			);
			return box.low.some(
				(least, k) =>
					least - (high[k] as number) > long ||
					(low[k] as number) - (box.high[k] as number) > long
			);
		})
	);
}

/** Clears the patches of floor that stand apart from the play space and are
 * a small part of it: a seed that landed on a roof, a ledge seen through a
 * window. A patch with a `spawn` cell on it stays, however small, unless it
 * is a room hidden far outside or below the map (Doublecross and Gorge have
 * one): the picture would shrink the map to a corner to have that on it. */
function dropSpecks(shown: Float32Array, grid: Grid, spawn: Uint8Array): void {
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
	const largest = sizes.reduce((most, size) => Math.max(most, size), 0);
	const keep = largest * SPECK;
	const main = [...sizes.keys()].filter((id) => (sizes[id] as number) >= keep);
	const far = farOff(label, main, grid, shown);
	const lived = new Set(label.filter((id, i) => spawn[i] && !far[id]));
	for (let i = 0; i < shown.length; i += 1) {
		const id = label[i] as number;
		if (id >= 0 && (sizes[id] as number) < keep && !lived.has(id)) {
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
	const margin = Math.ceil(MARGIN_HU / grid.cell);
	return {
		heights,
		maxC: Math.min(grid.columns - 1, maxC + margin),
		maxR: Math.min(grid.rows - 1, maxR + margin),
		minC: Math.max(0, minC - margin),
		minR: Math.max(0, minR - margin),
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

/** What a map's own file says of where it is played, each empty when the
 * file is not at hand or has none. */
export interface Played {
	/** The player clip brushes. */
	clips?: readonly ClipBrush[];
	nav?: readonly NavArea[];
	/** The spawn points of both teams, in HU. */
	spawns?: readonly Point[];
}

export function floorHeights(
	world: RadarWorld,
	seeds: readonly Point[],
	cell: number,
	{ clips = [], nav = [], spawns = [] }: Played = {},
	region?: Region
): FloorHeights {
	const grid = gridFor(world, cell, region);
	const floors = findFloors(world, grid);
	markBlocked(world, grid, floors);
	markClips(clips, grid, floors);
	const played = nav.length > 0 ? navCells(grid, nav, SPECK) : null;
	const onNav = played !== null && played.seeds.length > 0;
	const heights = shownHeights(
		floors,
		onNav
			? reachedFloors(grid, floors, [...spawns, ...played.seeds], [])
			: reachedFloors(grid, floors, spawns, seeds)
	);
	const home = cellsAround(grid, floors, spawns, NEAR_SPAWN / cell);
	if (onNav) {
		for (let i = 0; i < heights.length; i += 1) {
			if (!(played.near[i] || home[i])) {
				heights[i] = Number.NaN;
			}
		}
	}
	dropSpecks(heights, grid, cellsAround(grid, floors, spawns, 0));
	return { ...grid, heights };
}

/** Bakes the radar picture of a map from its triangles and the points the
 * fill starts from: its spawn points, and its nav mesh when it has one, else
 * where the map's cameras look. */
export function bakeRadar(
	world: RadarWorld,
	seeds: readonly Point[],
	cell: number,
	played: Played = {},
	region?: Region
): RadarBake {
	const { heights: shown, ...grid } = floorHeights(
		world,
		seeds,
		cell,
		played,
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
