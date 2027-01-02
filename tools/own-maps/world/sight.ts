// How much of the world one sees from a spot, worked out from the plan alone,
// before anything is compiled. Only sky hides land from TF2 (the cores of the
// hills and of the mesas); hills and houses are drawn in front of each other.
//
// TF2 does not look from the eyes but from a whole part of the map, and the
// compile cuts the map in parts of 1024 units at most. So the rays here start
// all around the part the spot is in.

import type { Box, Point } from "../solids";
import { EDGE } from "./ground";
import { inside } from "./hills";
import { coreOf, type Mesa } from "./mesas";
import { WORLD_HALF } from "./routes";

/** Units of one cell of the picture the rays run over. */
const CELL = 64;
const SIDE = (WORLD_HALF * 2) / CELL;
const PART = 1024;
/** Spots on each side of the part, and rays from each of them. */
const SPOTS = 17;
const RAYS = 1440;

export class Sight {
	private readonly closed = new Uint8Array(SIDE * SIDE);
	/** Cells that are not inside sky. */
	private open = 0;

	/** `boxes` are the sky columns inside the hills. */
	constructor(boxes: readonly Box[], mesas: readonly Mesa[]) {
		const cores = mesas.map(coreOf);
		for (const [x0, y0, , x1, y1] of boxes) {
			// The cells whose middle is in the box.
			const [west, south, east, north] = [x0, y0, x1, y1].map((value) =>
				Math.round((value + WORLD_HALF) / CELL)
			) as [number, number, number, number];
			for (let row = south; row < north; row++) {
				this.closed.fill(1, row * SIDE + west, row * SIDE + east);
			}
		}
		for (const cell of this.closed.keys()) {
			const [x, y] = [
				((cell % SIDE) + 0.5) * CELL - WORLD_HALF,
				(Math.floor(cell / SIDE) + 0.5) * CELL - WORLD_HALF,
			];
			const isClosed =
				this.closed[cell] === 1 ||
				Math.max(Math.abs(x), Math.abs(y)) > EDGE ||
				cores.some((ring) => inside(x, y, ring));
			this.closed[cell] = isClosed ? 1 : 0;
			this.open += isClosed ? 0 : 1;
		}
	}

	private cell(x: number, y: number): number {
		return (
			Math.floor((y + WORLD_HALF) / CELL) * SIDE +
			Math.floor((x + WORLD_HALF) / CELL)
		);
	}

	/** The share of the open land that is seen from the part `at` is in. */
	from(at: Point): number {
		const seen = new Uint8Array(this.closed.length);
		const [west, south] = at.map((value) => Math.floor(value / PART) * PART) as [
			number,
			number,
		];
		for (let spot = 0; spot < SPOTS * 4; spot++) {
			// Just inside the part, so a ray starts in its own cell.
			const along = 1 + ((PART - 2) * (spot % SPOTS)) / (SPOTS - 1);
			const across = Math.floor(spot / SPOTS) % 2 === 0 ? 1 : PART - 1;
			const [x, y] =
				spot < SPOTS * 2
					? [west + along, south + across]
					: [west + across, south + along];
			for (let ray = 0; ray < RAYS; ray++) {
				const turn = (ray / RAYS) * 2 * Math.PI;
				const [east, north] = [Math.cos(turn) * 32, Math.sin(turn) * 32];
				for (let step = 0; ; step++) {
					const cell = this.cell(x + east * step, y + north * step);
					if (this.closed[cell] !== 0) {
						break;
					}
					seen[cell] = 1;
				}
			}
		}
		return seen.reduce((sum, one) => sum + one, 0) / this.open;
	}
}
