// Small sums the ground of our own maps is made with.

import { dice, hull, type Point } from "./solids";

export interface Rock {
	at: Point;
	/** Half its width, east and north. */
	half: Point;
	height: number;
	seed: number;
}

/** 0 to 1 without a corner at either end. */
export function smooth(part: number): number {
	const t = Math.min(1, Math.max(0, part));
	return t * t * (3 - 2 * t);
}

/** A ring as a line that ends where it starts. */
export const closed = (ring: readonly Point[]): Point[] => [
	...ring,
	ring[0] as Point,
];

/** How far a spot is from a line through the points. */
export function fromLine(x: number, y: number, line: readonly Point[]): number {
	// A map asks this a hundred million times: no pairs, and one root at the end.
	let best = Number.POSITIVE_INFINITY;
	for (let row = 1; row < line.length; row++) {
		const a = line[row - 1] as Point;
		const b = line[row] as Point;
		const dx = b[0] - a[0];
		const dy = b[1] - a[1];
		// Two corners on one spot make a leg of no length.
		const length = dx * dx + dy * dy || 1;
		const along = ((x - a[0]) * dx + (y - a[1]) * dy) / length;
		const t = Math.min(1, Math.max(0, along));
		const east = x - a[0] - dx * t;
		const north = y - a[1] - dy * t;
		best = Math.min(best, east * east + north * north);
	}
	return Math.sqrt(best);
}

/** The foot of a rock seen from above. */
export function outline(rock: Rock): Point[] {
	const roll = dice(rock.seed);
	const corners = 11;
	return hull(
		Array.from({ length: corners }, (_, corner): Point => {
			const turn = ((corner + roll() * 0.6) / corners) * 2 * Math.PI;
			const reach = 0.84 + roll() * 0.16;
			return [
				rock.at[0] + Math.cos(turn) * rock.half[0] * reach,
				rock.at[1] + Math.sin(turn) * rock.half[1] * reach,
			];
		})
	);
}
