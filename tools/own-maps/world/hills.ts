// The hills and canyon walls between the places, and the four kinds of land.
// Hills fill every spot no road, rail, river or place needs, so from one place
// the next is out of view.

import { dice, type Point } from "../solids";
import { fromLine, outline, type Rock, smooth } from "../terrain";
import { PLACES } from "./places";
import {
	along,
	CAMPS,
	FIELDS,
	LINES_OF_RAIL,
	PIPES,
	RIM,
	RIVER,
	ROADS,
	WORLD_HALF,
} from "./routes";

export interface Land {
	desert: number;
	farm: number;
	forest: number;
	snow: number;
}

/** How much of each kind of land a spot is. The four add up to 1. */
export function landAt(x: number, y: number): Land {
	const wave =
		Math.sin(x / 1900 + 1.3) * 520 +
		Math.sin(y / 1500 + 0.4) * 480 +
		Math.sin((x + y) / 820) * 190;
	const snow = smooth((y + wave - 7900) / 2400);
	const farm =
		(1 - snow) *
		smooth((-x + wave - 7900) / 2200) *
		smooth((y + wave + 4300) / 2200);
	const forest =
		(1 - snow) *
		smooth((x + wave - 7700) / 2200) *
		smooth((y + wave - 1300) / 2000);
	return { desert: 1 - snow - farm - forest, farm, forest, snow };
}

export interface Hill extends Rock {
	ring: Point[];
}

/** A hill with a road through it. */
export interface Tunnel {
	from: Point;
	/** The road inside. */
	line: Point[];
	name: string;
	to: Point;
}

export const TUNNELS: readonly Tunnel[] = ROADS.flatMap((road) => {
	if (!road.tunnel) {
		return [];
	}
	const [from, to] = road.tunnel;
	const line = Array.from(
		{ length: 9 },
		(_, step) => along(road.line, from + ((to - from) * step) / 8).at
	);
	return [
		{
			from: line[0] as Point,
			line,
			name: `${road.from} to ${road.to}`,
			to: line.at(-1) as Point,
		},
	];
});

/** How far a spot is from everything that has to stay open. Under 0: inside. */
export function room(x: number, y: number): number {
	let free = Number.POSITIVE_INFINITY;
	const keep = (far: number, margin: number) => {
		free = Math.min(free, far - margin);
	};
	for (const road of ROADS) {
		keep(fromLine(x, y, road.line), 290);
	}
	for (const rail of LINES_OF_RAIL) {
		keep(fromLine(x, y, rail), 210);
	}
	for (const pipe of PIPES) {
		keep(fromLine(x, y, pipe), 150);
	}
	keep(fromLine(x, y, RIVER), 470);
	for (const place of PLACES) {
		keep(Math.hypot(x - place.at[0], y - place.at[1]), place.radius);
	}
	for (const camp of CAMPS) {
		keep(Math.hypot(x - camp.at[0], y - camp.at[1]), 620);
		if (camp.gate) {
			keep(fromLine(x, y, [camp.at, camp.gate]), 270);
		}
	}
	for (const field of FIELDS) {
		const turn = (-field.turn * Math.PI) / 180;
		const [dx, dy] = [x - field.at[0], y - field.at[1]];
		const east = Math.abs(dx * Math.cos(turn) - dy * Math.sin(turn));
		const north = Math.abs(dx * Math.sin(turn) + dy * Math.cos(turn));
		keep(
			Math.hypot(
				Math.max(0, east - field.size[0] / 2),
				Math.max(0, north - field.size[1] / 2)
			),
			60
		);
	}
	return free;
}

/** Hills on a loose grid, big ones first, then smaller ones in what is left. */
const PASSES = [
	{ gap: 1250, least: 520, most: 1050 },
	{ gap: 760, least: 300, most: 620 },
	{ gap: 460, least: 190, most: 360 },
] as const;

export function hills(): Hill[] {
	const roll = dice(20_270_102);
	const found: Hill[] = [];
	for (const pass of PASSES) {
		let odd = false;
		for (let y = -WORLD_HALF; y <= WORLD_HALF; y += pass.gap * 0.87) {
			odd = !odd;
			for (let x = -WORLD_HALF; x <= WORLD_HALF; x += pass.gap) {
				const at: Point = [
					x + (odd ? pass.gap / 2 : 0) + (roll() - 0.5) * pass.gap * 0.5,
					y + (roll() - 0.5) * pass.gap * 0.5,
				];
				const [part, high] = [roll(), roll()];
				const seed = 1 + Math.floor(roll() * 1e6);
				if (Math.max(Math.abs(at[0]), Math.abs(at[1])) > WORLD_HALF - 100) {
					continue;
				}
				const half = Math.min(pass.most, room(...at));
				const covered = found.some(
					(hill) =>
						Math.hypot(hill.at[0] - at[0], hill.at[1] - at[1]) <
						hill.half[0] * 0.8
				);
				if (half < pass.least || covered) {
					continue;
				}
				const rock: Rock = {
					at,
					half: [half, half * (0.84 + part * 0.16)],
					height: Math.round((560 + half * 0.75 + high * 320) / 32) * 32,
					seed,
				};
				found.push({ ...rock, ring: outline(rock) });
			}
		}
	}
	return found;
}

/** Is a spot in a ring? Its corners run counterclockwise. */
export function inside(x: number, y: number, ring: readonly Point[]): boolean {
	return ring.every((a, row) => {
		const b = ring[(row + 1) % ring.length] as Point;
		return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0;
	});
}

/** Hills share the heights of their ledges, so they grow into one wall. */
export const LEDGE = 192;

/** How high a hill is at a spot: a steep side, then ledges up to its top. */
function rise(hill: Hill, x: number, y: number): number {
	let out = 0;
	for (const [row, a] of hill.ring.entries()) {
		const b = hill.ring[(row + 1) % hill.ring.length] as Point;
		const [nx, ny] = [b[1] - a[1], a[0] - b[0]];
		const own = (x - hill.at[0]) * nx + (y - hill.at[1]) * ny;
		const edge = (a[0] - hill.at[0]) * nx + (a[1] - hill.at[1]) * ny;
		out = Math.max(out, own / edge);
	}
	if (out >= 1) {
		return 0;
	}
	const part =
		out > 0.86 ? ((1 - out) / 0.14) * 0.62 : 0.62 + (0.86 - out) * 0.62;
	return hill.height * Math.min(1, part);
}

/**
 * Heights of the hills over the whole world, north-west corner first. `inset`
 * is where in its cell each is taken: 0.5 the middle (a picture), 0 the corner
 * (the ground, whose first and last rows lie on the edge of the world).
 */
export function relief(
	stones: readonly Hill[],
	side: number,
	inset: 0 | 0.5 = 0.5
): Float32Array {
	const heights = new Float32Array(side * side);
	const unit = (WORLD_HALF * 2) / (side - 1 + 2 * inset);
	for (const hill of stones) {
		const reach = Math.max(...hill.half);
		const first = (value: number) =>
			Math.max(0, Math.floor((value - reach) / unit));
		const last = (value: number) =>
			Math.min(side - 1, Math.ceil((value + reach) / unit));
		const [cx, cy] = [hill.at[0] + WORLD_HALF, WORLD_HALF - hill.at[1]];
		for (let row = first(cy); row <= last(cy); row++) {
			for (let column = first(cx); column <= last(cx); column++) {
				const x = (column + inset) * unit - WORLD_HALF;
				const y = WORLD_HALF - (row + inset) * unit;
				const cell = row * side + column;
				heights[cell] = Math.max(heights[cell] ?? 0, rise(hill, x, y));
			}
		}
	}
	for (let row = 0; row < side; row++) {
		for (let column = 0; column < side; column++) {
			const cell = row * side + column;
			const own = heights[cell] ?? 0;
			const ledge = Math.floor(own / LEDGE) * LEDGE;
			const over = (own - ledge) / LEDGE;
			heights[cell] = own <= 0 ? 0 : ledge + LEDGE * (0.25 * over + 0.75 * over ** 5);
		}
	}
	return heights;
}

/** Trees on the lower hills of the forest. */
export function trees(stones: readonly Hill[]): Point[] {
	const roll = dice(4242);
	return stones.flatMap((hill) =>
		Array.from({ length: Math.round(hill.half[0] / 110) }, (): Point => {
			const [turn, far] = [roll() * 2 * Math.PI, 0.25 + roll() * 0.65];
			return [
				hill.at[0] + Math.cos(turn) * hill.half[0] * far,
				hill.at[1] + Math.sin(turn) * hill.half[1] * far,
			];
		}).filter(([x, y]) => landAt(x, y).forest > 0.45 + roll() * 0.4)
	);
}

const CELL = 64;

/** What a hill covers, on a grid of 64 units: for walks and for views. */
export class Cover {
	private readonly cells: Uint8Array;
	private readonly side = (RIM * 2) / CELL;

	constructor(stones: readonly Pick<Hill, "at" | "half" | "ring">[]) {
		const side = Math.floor(this.side);
		this.cells = new Uint8Array(side * side);
		for (const hill of stones) {
			const reach = Math.max(...hill.half) + CELL;
			for (let x = hill.at[0] - reach; x <= hill.at[0] + reach; x += CELL) {
				for (let y = hill.at[1] - reach; y <= hill.at[1] + reach; y += CELL) {
					const cell = this.cell(x, y);
					if (cell >= 0 && inside(...this.middle(cell), hill.ring)) {
						this.cells[cell] = 1;
					}
				}
			}
		}
	}

	/** Close every spot that is true for as well. */
	close(covered: (x: number, y: number) => boolean): this {
		for (const cell of this.cells.keys()) {
			if (covered(...this.middle(cell))) {
				this.cells[cell] = 1;
			}
		}
		return this;
	}

	private cell(x: number, y: number): number {
		const side = Math.floor(this.side);
		const [column, row] = [
			Math.floor((x + RIM) / CELL),
			Math.floor((y + RIM) / CELL),
		];
		return column < 0 || row < 0 || column >= side || row >= side
			? -1
			: row * side + column;
	}

	private middle(cell: number): Point {
		const side = Math.floor(this.side);
		return [
			((cell % side) + 0.5) * CELL - RIM,
			(Math.floor(cell / side) + 0.5) * CELL - RIM,
		];
	}

	open(x: number, y: number): boolean {
		const cell = this.cell(x, y);
		return cell >= 0 && this.cells[cell] === 0;
	}

	/** How far one sees from a spot before a hill or the rim is in the way. */
	view(from: Point, degrees: number): number {
		const turn = (degrees * Math.PI) / 180;
		let far = 0;
		while (
			this.open(
				from[0] + Math.cos(turn) * far,
				from[1] + Math.sin(turn) * far
			)
		) {
			far += CELL;
		}
		return far;
	}

	sees(from: Point, to: Point): boolean {
		const far = Math.hypot(to[0] - from[0], to[1] - from[1]);
		const degrees =
			(Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI;
		return this.view(from, degrees) >= far;
	}

	/** All open spots one can walk to, and the share of the land that is. */
	walkable(from: Point): { reached: (at: Point) => boolean; share: number } {
		const side = Math.floor(this.side);
		const seen = new Uint8Array(this.cells.length);
		const queue = [this.cell(...from)];
		seen[queue[0] as number] = 1;
		let count = 0;
		for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
			count += 1;
			const column = next % side;
			for (const to of [
				column > 0 ? next - 1 : -1,
				column < side - 1 ? next + 1 : -1,
				next - side,
				next + side,
			]) {
				if (to >= 0 && to < seen.length && !seen[to] && !this.cells[to]) {
					seen[to] = 1;
					queue.push(to);
				}
			}
		}
		return {
			reached: ([x, y]) => seen[this.cell(x, y)] === 1,
			share: count / this.cells.length,
		};
	}
}
