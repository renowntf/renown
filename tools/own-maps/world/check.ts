// What has to be true of the world before it is worth a compile. Returns what
// is wrong, in words, and the numbers the plan shows.

import type { Point } from "../solids";
import { closed, fromLine } from "../terrain";
import { Cover, type Hill, inside } from "./hills";
import { MESAS } from "./mesas";
import { PLACES, partRing } from "./places";
import {
	BOMB_PATH,
	CAMPS,
	HATCH,
	LINES_OF_RAIL,
	MEASURES,
	ROAD_WIDTH,
	ROADS,
	STARTS,
} from "./routes";

/** A tank goes under anything that starts this high. */
const TANK_HIGH = 260;

/** Is the part closer to the line than a road needs? */
export function inTheWay(
	ring: readonly Point[],
	line: readonly Point[],
	far: number
): boolean {
	return ring.some((a, row) => {
		const b = ring[(row + 1) % ring.length] as Point;
		const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 40);
		return Array.from({ length: steps }, (_, step): Point => [
			a[0] + ((b[0] - a[0]) * step) / steps,
			a[1] + ((b[1] - a[1]) * step) / steps,
		]).some(([x, y]) => fromLine(x, y, line) < far);
	});
}

/** What a mesa leaves free on each side of the middle of a way. */
const LANES = { bomb: 290, house: 98, rail: 160, road: 235 };

/** Rocks between the roads, and never on one. */
function mesasInTheWay(): string[] {
	const ways = [
		...ROADS.map(({ from, line, to }) => ({
			far: LANES.road,
			line,
			name: `the road ${from}-${to}`,
		})),
		...LINES_OF_RAIL.map((line) => ({ far: LANES.rail, line, name: "the rails" })),
		{ far: LANES.bomb, line: BOMB_PATH, name: "the bomb path" },
	];
	return MESAS.flatMap(({ key, ring }) => [
		...ways
			.filter(({ far, line }) => inTheWay(ring, line, far))
			.map(({ name }) => `the mesa ${key} stands on ${name}`),
		...PLACES.filter((place) =>
			place.parts.some((part) => {
				const house = partRing(place, part);
				return (
					inTheWay(ring, closed(house), LANES.house) ||
					house.some(([x, y]) => inside(x, y, ring))
				);
			})
		).map((place) => `the mesa ${key} stands in ${place.key}`),
	]);
}

/** A wall this high hides what is behind it. */
const EYES = 200;

const middleOf = (ring: readonly Point[]): Point => [
	ring.reduce((sum, [x]) => sum + x, 0) / ring.length,
	ring.reduce((sum, [, y]) => sum + y, 0) / ring.length,
];

export interface Findings {
	/** The longest view from a road, a place or a camp, and from where. */
	longest: { at: Point; degrees: number; far: number };
	share: number;
	wrong: string[];
}

export function check(stones: readonly Hill[]): Findings {
	const wrong = mesasInTheWay();
	const rocks = [...stones, ...MESAS];
	const cover = new Cover(rocks);
	for (const place of PLACES) {
		for (const [row, part] of place.parts.entries()) {
			const ring = partRing(place, part);
			if (part.heights[0] >= TANK_HIGH || part.heights[1] <= 0) {
				continue;
			}
			const name = `${place.key} part ${row}`;
			for (const road of ROADS) {
				if (inTheWay(ring, road.line, ROAD_WIDTH / 2 + 10)) {
					wrong.push(`${name} stands on the road ${road.from}-${road.to}`);
				}
			}
			for (const rail of LINES_OF_RAIL) {
				if (inTheWay(ring, rail, 90)) {
					wrong.push(`${name} stands on the rails`);
				}
			}
			if (inTheWay(ring, BOMB_PATH, 170)) {
				wrong.push(`${name} stands on the bomb path`);
			}
		}
	}
	// Buildings and the spire hide the far side too.
	const sight = new Cover([
		...rocks,
		...PLACES.flatMap((place) =>
			place.parts
				.filter(({ heights }) => heights[0] === 0 && heights[1] >= EYES)
				.map((part) => ({
					at: middleOf(partRing(place, part)),
					half: part.size,
					ring: partRing(place, part),
				}))
		),
	]);
	const walk = cover.walkable(HATCH);
	for (const { at, key } of PLACES) {
		if (!walk.reached(at)) {
			wrong.push(`no way from ${key} to the hatch`);
		}
	}
	for (const { at, label } of [...CAMPS, ...STARTS, ...MEASURES]) {
		if (!walk.reached(at)) {
			wrong.push(`no way from ${label} to the hatch`);
		}
	}
	for (const [row, a] of PLACES.entries()) {
		for (const b of PLACES.slice(row + 1)) {
			if (sight.sees(a.at, b.at)) {
				wrong.push(`${a.key} sees ${b.key}`);
			}
		}
	}
	let longest = { at: HATCH, degrees: 0, far: 0 };
	const spots: Point[] = [
		...PLACES.map(({ at }) => at),
		...CAMPS.map(({ at }) => at),
		...ROADS.flatMap(({ line }) => line),
	];
	for (const at of spots) {
		for (let degrees = 0; degrees < 360; degrees += 2) {
			const far = sight.view(at, degrees);
			if (far > longest.far) {
				longest = { at, degrees, far };
			}
		}
	}
	return { longest, share: walk.share, wrong };
}
