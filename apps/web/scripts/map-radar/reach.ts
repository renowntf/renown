// Where a merc gets to on the floors of the radar bake (bake.ts): from the
// points the bake starts at, a fill walks to every floor a merc reaches, a
// step or a jump up, any drop down, never through a wall. A start taken
// from a camera's view can land on a roof, so the floors that are only got
// to that way, and lie over the play space, are taken out.

import { type Floors, type Grid, LAYERS, STEP } from "./grid";

export type Point = readonly [number, number, number];

/** What a jump gets onto. */
const JUMP = 56;
/** The longest drop the fill takes: deeper is a pit a merc dies in. */
const DROP = 320;
/** A patch of floors is a roof when more than this part of it lies over
 * the play space. */
const ROOF = 0.5;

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
export function* besides(grid: Grid, cell: number): Generator<number> {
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
export function walk(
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

/** The floors beside a floor a merc gets onto from it. */
function* onward(grid: Grid, floors: Floors, node: number): Generator<number> {
	const h = floors.heights[node] as number;
	for (const beside of besides(grid, Math.floor(node / LAYERS))) {
		yield* reachable(floors, beside, h);
	}
}

/** The cells no more than `far` cells' walk from the points, 1 or 0 each. */
export function cellsAround(
	grid: Grid,
	floors: Floors,
	points: readonly Point[],
	far: number
): Uint8Array {
	const near = new Uint8Array(grid.columns * grid.rows);
	const seen = new Uint8Array(floors.blocked.length);
	let edge = points
		.map((point) => nodeNear(grid, floors, point))
		.filter((node) => node >= 0);
	for (let step = 0; step <= far && edge.length > 0; step += 1) {
		const next: number[] = [];
		for (const node of edge) {
			if (!seen[node]) {
				seen[node] = 1;
				near[Math.floor(node / LAYERS)] = 1;
				next.push(...onward(grid, floors, node));
			}
		}
		edge = next;
	}
	return near;
}

/** The floors a merc gets to from the `starts` floors, 1 or 0 each. */
function fill(
	grid: Grid,
	floors: Floors,
	starts: Iterable<number>
): Uint8Array {
	const reached = new Uint8Array(floors.blocked.length);
	walk(starts, reached, 1, (node) => onward(grid, floors, node));
	return reached;
}

/** The patches of the reached floors a merc walks around in both ways (no
 * drop he cannot jump back up): the patch of each floor, or -1, and the
 * floors in each. */
function patches(
	grid: Grid,
	floors: Floors,
	reached: Uint8Array
): { patch: Int32Array; sizes: number[] } {
	const patch = new Int32Array(reached.length).fill(-1);
	const sizes: number[] = [];
	const bothWays = function* (node: number) {
		const h = floors.heights[node] as number;
		for (const beside of besides(grid, Math.floor(node / LAYERS))) {
			for (const next of reachable(floors, beside, h)) {
				const back = (floors.heights[next] as number) >= h - JUMP;
				if (reached[next] && back && (patch[next] as number) < 0) {
					yield next;
				}
			}
		}
	};
	for (let node = 0; node < reached.length; node += 1) {
		if (reached[node] && (patch[node] as number) < 0) {
			sizes.push(walk([node], patch, sizes.length, bothWays));
		}
	}
	return { patch, sizes };
}

/** The reached floors without the roofs: the largest patch a merc walks
 * around in is the ground, with all he drops to from it; another patch
 * stays when it lies beside that (a spawn with a drop out of it), and
 * goes when it lies over it. */
function withoutRoofs(
	grid: Grid,
	floors: Floors,
	reached: Uint8Array
): Uint8Array {
	const { patch, sizes } = patches(grid, floors, reached);
	const largest = sizes.indexOf(sizes.reduce((a, b) => Math.max(a, b), 0));
	const nodes = (keep: (node: number) => boolean) => {
		const kept: number[] = [];
		for (let node = 0; node < reached.length; node += 1) {
			if (reached[node] && keep(node)) {
				kept.push(node);
			}
		}
		return kept;
	};
	const ground = fill(
		grid,
		floors,
		nodes((node) => patch[node] === largest)
	);
	const all = new Int32Array(sizes.length);
	const over = new Int32Array(sizes.length);
	for (const node of nodes((at) => !ground[at])) {
		const id = patch[node] as number;
		all[id] = (all[id] as number) + 1;
		const base = node - (node % LAYERS);
		for (let below = base; below < node; below += 1) {
			if (ground[below]) {
				over[id] = (over[id] as number) + 1;
				break;
			}
		}
	}
	return fill(
		grid,
		floors,
		nodes((node) => {
			const id = patch[node] as number;
			return (
				ground[node] === 1 || (over[id] as number) <= (all[id] as number) * ROOF
			);
		})
	);
}

/** The floors a merc gets to from the points the bake starts at, 1 or 0
 * for each floor of each cell. A merc or a robot does stand at each of the
 * `sure` points (the nav mesh, the spawn points). A `seed` may lie on a
 * roof (a camera's view), so the roofs got to from those are taken out. */
export function reachedFloors(
	grid: Grid,
	floors: Floors,
	sure: readonly Point[],
	seeds: readonly Point[]
): Uint8Array {
	const from = (points: readonly Point[]) =>
		fill(
			grid,
			floors,
			points.map((point) => nodeNear(grid, floors, point))
		);
	const stood = from(sure);
	const all = seeds.length > 0 ? from([...sure, ...seeds]) : stood;
	if (all === stood || !all.includes(1)) {
		return all;
	}
	return withoutRoofs(grid, floors, all).map((on, node) =>
		on || stood[node] ? 1 : 0
	);
}
