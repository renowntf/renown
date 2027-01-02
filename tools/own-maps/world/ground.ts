// The ground of the world: one height for every 128 units, hills included, cut
// into displacement tiles. The hills are ground and not brushes: about a
// thousand hills in ledges would need some 177,000 planes, and a map can have
// 65,536. What hides the far side are the sky columns inside the hills.

import {
	type Box,
	box,
	NODRAW,
	type Point,
	SKYBOX,
	type Solid,
} from "../solids";
import { fromLine, smooth } from "../terrain";
import { type Hill, landAt, relief, room, TUNNELS } from "./hills";
import { PLACES } from "./places";
import { bridges, CAMPS, RIVER, ROADS, WORLD_HALF } from "./routes";

/** Units between two heights. */
export const STEP = 128;
const SIDE = (WORLD_HALF * 2) / STEP + 1;
/** A displacement of power 3: 8 steps each way. */
const STEPS = 8;
const TILE = STEP * STEPS;
/** The flat face under the ground. All of the ground is over it. */
const BASE = -256;
export const FLOOR = BASE - 16;
export const CEILING = 2048;
/** The sky walls start here, inside the rock that closes the world. */
export const EDGE = WORLD_HALF - 512;
const OUTSIDE = WORLD_HALF + 16;
/** Units of ground for one luxel: finer light costs more of the 16 MB. */
const LIGHT = 64;

const BED = -96;
/** Half the river bed, and where its bank ends. About 24 degrees. */
const BANK: readonly [number, number] = [200, 420];
const SWELL = 60;
/** What bots and players walk up (TF2's nav_slope_limit). */
const STEEP = 0.7;

const LANDS = {
	desert: "nature/blendrockground004",
	farm: "nature/blendgroundtograss001b",
	forest: "nature/blendgroundtograss007_nodetail",
	snow: "nature/blendgroundtosnow001",
} as const;
export const GROUND_MATERIALS: readonly string[] = Object.values(LANDS);

const CROSSINGS = bridges();

/** How far a spot is from everything that needs level ground. */
function fromBuilt(x: number, y: number): number {
	return Math.min(
		fromLine(x, y, RIVER) - BANK[1],
		...PLACES.map(
			({ at, radius }) => Math.hypot(x - at[0], y - at[1]) - radius
		),
		...CAMPS.map(({ at }) => Math.hypot(x - at[0], y - at[1]) - 620),
		...TUNNELS.map(({ line }) => fromLine(x, y, line) - 520),
		...CROSSINGS.map(({ at }) => Math.hypot(x - at[0], y - at[1]) - 700)
	);
}

/** Between the hills: gentle swells, the river bed, the rock all around. */
function low(x: number, y: number): number {
	const rim = (Math.max(Math.abs(x), Math.abs(y)) - 14_600) / 250;
	if (rim > 0) {
		return Math.min(1, rim) * 1216;
	}
	const river = (fromLine(x, y, RIVER) - BANK[0]) / (BANK[1] - BANK[0]);
	if (river < 1) {
		return BED * (1 - Math.max(0, river));
	}
	const swell =
		Math.sin(x / 1100 + 0.7) * Math.cos(y / 900 + 0.2) * 0.7 +
		Math.sin((x - y) / 1700) * 0.3;
	return SWELL * swell * smooth(fromBuilt(x, y) / 900);
}

/** 0 shows the dirt of roads, yards and the river, 255 what lies beside them. */
function blend(x: number, y: number): number {
	const road = Math.min(...ROADS.map(({ line }) => fromLine(x, y, line)));
	const yard = Math.min(
		...PLACES.map(
			({ at, radius }) => Math.hypot(x - at[0], y - at[1]) / radius
		)
	);
	// The dirt goes halfway up the bank.
	const river = (fromLine(x, y, RIVER) - BANK[0]) / (BANK[1] - BANK[0]);
	return Math.round(
		255 *
			smooth((road - 130) / 200) *
			smooth((yard - 0.5) / 0.4) *
			smooth((river - 0.5) / 0.5)
	);
}

export class Ground {
	private readonly heights: Float32Array;

	constructor(stones: readonly Hill[]) {
		const hills = relief(stones, SIDE, 0);
		this.heights = new Float32Array(SIDE * SIDE);
		for (let row = 0; row < SIDE; row++) {
			for (let column = 0; column < SIDE; column++) {
				const x = column * STEP - WORLD_HALF;
				const y = row * STEP - WORLD_HALF;
				const plain = low(x, y);
				// A slope reaches one step further than its hill.
				const hill = hills[(SIDE - 1 - row) * SIDE + column] ?? 0;
				this.heights[row * SIDE + column] =
					hill > 0 && room(x, y) >= 40 ? Math.max(plain, hill) : plain;
			}
		}
	}

	private corner(column: number, row: number): number {
		const inside = (value: number) => Math.min(SIDE - 1, Math.max(0, value));
		return this.heights[inside(row) * SIDE + inside(column)] ?? 0;
	}

	/** The cell a spot is in: its four heights, and where in it the spot is. */
	private cell(x: number, y: number) {
		const [east, north] = [(x + WORLD_HALF) / STEP, (y + WORLD_HALF) / STEP];
		const [column, row] = [Math.floor(east), Math.floor(north)];
		return {
			corners: [
				this.corner(column, row),
				this.corner(column + 1, row),
				this.corner(column, row + 1),
				this.corner(column + 1, row + 1),
			] as const,
			east: east - column,
			north: north - row,
		};
	}

	at(x: number, y: number): number {
		const { corners, east, north } = this.cell(x, y);
		const [a, b, c, d] = corners;
		const south = a + (b - a) * east;
		return south + (c + (d - c) * east - south) * north;
	}

	/** Can one walk here? The steepest way over the cell decides. */
	level(x: number, y: number): boolean {
		const [a, b, c, d] = this.cell(x, y).corners;
		const east = Math.max(Math.abs(b - a), Math.abs(d - c));
		const north = Math.max(Math.abs(c - a), Math.abs(d - b));
		return Math.hypot(east, north) / STEP <= STEEP;
	}

	/** The lowest ground of a cell of two steps, its south-west corner here. */
	lowest(x: number, y: number): number {
		const [column, row] = [(x + WORLD_HALF) / STEP, (y + WORLD_HALF) / STEP];
		let least = Number.POSITIVE_INFINITY;
		for (let north = 0; north <= 2; north++) {
			for (let east = 0; east <= 2; east++) {
				least = Math.min(least, this.corner(column + east, row + north));
			}
		}
		return least;
	}

	tiles(): Solid[] {
		const solids: Solid[] = [];
		for (let x = -WORLD_HALF; x < WORLD_HALF; x += TILE) {
			for (let y = -WORLD_HALF; y < WORLD_HALF; y += TILE) {
				solids.push(this.tile(x, y));
			}
		}
		return solids;
	}

	private tile(x0: number, y0: number): Solid {
		const land = landAt(x0 + TILE / 2, y0 + TILE / 2);
		const main = (Object.keys(LANDS) as (keyof typeof LANDS)[]).reduce(
			(best, one) => (land[one] > land[best] ? one : best)
		);
		const solid = box([x0, y0, FLOOR, x0 + TILE, y0 + TILE, BASE], {
			bottom: NODRAW,
			lightmap: LIGHT,
			side: NODRAW,
			top: LANDS[main],
		});
		const spots = Array.from({ length: STEPS + 1 }, (_, row) =>
			Array.from(
				{ length: STEPS + 1 },
				(__, column): Point => [x0 + column * STEP, y0 + row * STEP]
			)
		);
		for (const face of solid.faces) {
			if (face.material !== NODRAW) {
				face.displacement = {
					alphas: spots.map((row) => row.map(([x, y]) => blend(x, y))),
					heights: spots.map((row) => row.map(([x, y]) => this.at(x, y) - BASE)),
					start: [x0, y0, BASE],
				};
			}
		}
		return solid;
	}
}

/** The closed box around the world: sky, and a floor under the ground. */
export function shell(): Solid[] {
	const sky = { side: SKYBOX };
	const [near, far] = [EDGE, OUTSIDE];
	return [
		box([-far, -far, FLOOR - 16, far, far, FLOOR], { side: NODRAW }),
		box([-far, -far, CEILING, far, far, CEILING + 16], sky),
		box([-far, -far, FLOOR, -near, far, CEILING], sky),
		box([near, -far, FLOOR, far, far, CEILING], sky),
		box([-near, -far, FLOOR, near, -near, CEILING], sky),
		box([-near, near, FLOOR, near, far, CEILING], sky),
	];
}

const CELL = STEP * 2;
/** A cell under this much hill hides what is behind it. */
const HIDES = 576;

interface Patch {
	area: number;
	from: number;
	high: number;
	row: number;
	to: number;
}

/** The biggest rectangle of closed cells that is left. */
function biggest(closed: readonly Uint8Array[]): Patch {
	let best: Patch = { area: 0, from: 0, high: 0, row: 0, to: 0 };
	const high = new Array<number>(closed.length).fill(0);
	for (const [row, cells] of closed.entries()) {
		for (const [column, cell] of cells.entries()) {
			high[column] = cell ? (high[column] ?? 0) + 1 : 0;
		}
		for (let from = 0; from < high.length; from++) {
			let least = high[from] ?? 0;
			for (let to = from + 1; least > 0; to++) {
				const area = least * (to - from);
				if (area > best.area) {
					best = { area, from, high: least, row: row + 1 - least, to };
				}
				least = Math.min(least, high[to] ?? 0);
			}
		}
	}
	return best;
}

/** The cells inside the hills, joined into few big rectangles. */
export function columns(ground: Ground): Box[] {
	const side = (EDGE * 2) / CELL;
	const start = (cell: number) => cell * CELL - EDGE;
	const closed = Array.from({ length: side }, (_, row) =>
		Uint8Array.from({ length: side }, (__, column) =>
			ground.lowest(start(column), start(row)) >= HIDES ? 1 : 0
		)
	);
	const found: Box[] = [];
	for (let one = biggest(closed); one.area > 0; one = biggest(closed)) {
		for (let row = one.row; row < one.row + one.high; row++) {
			closed[row]?.fill(0, one.from, one.to);
		}
		found.push([
			start(one.from),
			start(one.row),
			FLOOR,
			start(one.to),
			start(one.row + one.high),
			CEILING,
		]);
	}
	return found;
}
