// What stands on the ground: the grey blocks of each place that has no look of
// its own yet (looks.ts), bridge decks, rails, pipelines and tunnels. All of it
// is read from places.ts and routes.ts, so a change in the plan is a change in
// the map.

import {
	between,
	extrude,
	NODRAW,
	type Point,
	type Skin,
	type Solid,
	type Vec,
} from "../solids";
import { closed, fromLine } from "../terrain";
import type { Ground } from "./ground";
import { inside, TUNNELS } from "./hills";
import { MESAS } from "./mesas";
import { type Part, PLACES, type Place, partRing } from "./places";
import {
	along,
	BOMB_PATH,
	bridges,
	CAMPS,
	lengthOf,
	LINES_OF_RAIL,
	PIPES,
	RIVER,
	ROAD_WIDTH,
	ROADS,
} from "./routes";

/** All a block needs to know of the ground. */
export type Heights = Pick<Ground, "at">;

const WALL = "dev/graygrid";
const FLAT = "dev/reflectivity_30";
const ROCK = "nature/rockwall010";
/** Coarse light: this is a size test. */
const LIGHT = 32;
const GREY: Skin = { lightmap: LIGHT, side: WALL, top: FLAT };
const DARK: Skin = { lightmap: LIGHT, side: FLAT };

/** Feet go this far into the ground, so no gap shows on a slope. */
const SUNK = 24;
/** Where the bank of the river ends (ground.ts), and a little over it. */
const SHORE = 440;
/** Past this the canyon wall starts. */
const LAST = 14_500;

const DECK = { high: 4, low: -24 };
/** A bed of gravel, and two rails on it. */
const RAIL = { from: 26, half: 80, high: 6, to: 32, top: 14 };
const GRAVEL: Skin = { lightmap: LIGHT, side: "nature/gravelground001" };
const STEEL: Skin = { lightmap: LIGHT, side: "metal/ibeam001b" };
const PIPE = { half: 48, high: 352, low: 256 };
const TUNNEL = { far: 420, high: 320, near: 300, roof: 640 };
/** What a road needs free on each side of its middle, walls included. */
const PASSAGE = 290;

/** Nothing that stands on the ground is within `far` of a spot. */
export function isFree([x, y]: Point, far: number): boolean {
	const isOutside = (ring: readonly Point[]) =>
		!inside(x, y, ring) && fromLine(x, y, closed(ring)) >= far;
	return (
		MESAS.every(({ ring }) => isOutside(ring)) &&
		PLACES.every((place) =>
			place.parts.every(
				(part) =>
					part.heights[0] >= TUNNEL.high ||
					part.heights[1] <= 0 ||
					isOutside(partRing(place, part))
			)
		)
	);
}

/** How high the feet are of somebody at a spot: on the ground or on a block. */
export function standAt(ground: Heights, [x, y]: Point): number {
	const under = PLACES.flatMap((place) =>
		place.parts
			.filter((part) => inside(x, y, partRing(place, part)))
			.map(({ heights }) => heights)
	).sort((a, b) => a[0] - b[0]);
	return under.reduce(
		(feet, [foot, top]) => (foot <= feet ? Math.max(feet, top) : feet),
		ground.at(x, y)
	);
}

function blockOf(ground: Heights, place: Place, part: Part): Solid {
	const ring = partRing(place, part);
	const [foot, top] = part.heights;
	const centre: Point = [place.at[0] + part.at[0], place.at[1] + part.at[1]];
	const lowest = Math.min(...[centre, ...ring].map(([x, y]) => ground.at(x, y)));
	const low = foot === 0 ? Math.min(0, lowest) - SUNK : foot;
	const skin: Skin = { ...GREY, bottom: foot > 0 ? WALL : NODRAW };
	if (part.kind === "ramp") {
		const half = part.size[0] / 2;
		const profile: Point[] = [
			[-half, low],
			[half, low],
			[half, top],
			[-half, 0],
		];
		return extrude(profile, centre, part.turn, part.size[1], skin);
	}
	const at = (z: number) => ring.map(([x, y]): Vec => [x, y, z]);
	return between(at(low), at(top), skin);
}

export const blocksOf = (ground: Heights, place: Place): Solid[] =>
	place.parts.map((part) => blockOf(ground, place, part));

/** The same line in even steps. */
export function inSteps(line: readonly Point[], step: number): Point[] {
	const count = Math.max(1, Math.round(lengthOf(line) / step));
	return Array.from(
		{ length: count + 1 },
		(_, row) => along(line, row / count).at
	);
}

/**
 * One solid for each step of a line, `sides` units to its left. Both ends of
 * a step are square to it, which keeps all faces flat, and a bit longer than
 * the step, which closes the bends.
 */
export function bars(
	line: readonly Point[],
	sides: readonly [number, number],
	heights: (at: Point) => readonly [number, number],
	skin: Skin,
	keep: (middle: Point) => boolean = () => true
): Solid[] {
	const more = Math.max(...sides.map(Math.abs)) * 0.12;
	return line.slice(1).flatMap((b, row) => {
		const a = line[row] as Point;
		const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
		const [east, north] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
		const aside = (sides[0] + sides[1]) / 2;
		const centre: Point = [
			(a[0] + b[0]) / 2 - north * aside,
			(a[1] + b[1]) / 2 + east * aside,
		];
		if (long < 1 || !keep(centre)) {
			return [];
		}
		const ring = (at: Point, way: 1 | -1): Vec[] => {
			const [low, high] = heights(at);
			return (
				[
					[sides[0], low],
					[sides[1], low],
					[sides[1], high],
					[sides[0], high],
				] as const
			).map(([side, z]) => [
				at[0] + way * more * east - side * north,
				at[1] + way * more * north + side * east,
				z,
			]);
		};
		return [between(ring(a, -1), ring(b, 1), skin)];
	});
}

const isNear = (a: Point, b: Point, far: number): boolean =>
	Math.hypot(a[0] - b[0], a[1] - b[1]) < far;

/** Roads go level over the river. A place can have a bridge of its own. */
export function decks(): Solid[] {
	const own = PLACES.flatMap((place) =>
		place.parts
			.filter(({ heights }) => heights[0] < 0)
			.map((part) => partRing(place, part))
	);
	const crossings = bridges().filter(
		({ at, name }) =>
			name === "road" && !own.some((ring) => inside(...at, ring))
	);
	return ROADS.flatMap(({ line }) =>
		bars(
			inSteps(line, 160),
			[-ROAD_WIDTH / 2, ROAD_WIDTH / 2],
			() => [DECK.low, DECK.high],
			DARK,
			(middle) =>
				fromLine(...middle, RIVER) < SHORE &&
				crossings.some(({ at }) => isNear(at, middle, 700))
		)
	);
}

const isInWorld = ([x, y]: Point): boolean =>
	Math.max(Math.abs(x), Math.abs(y)) < LAST;

export const rails = (ground: Heights): Solid[] =>
	LINES_OF_RAIL.flatMap((rail) => {
		const line = inSteps(rail, 256);
		// Over the river the rails stay level.
		const level = (at: Point): number =>
			fromLine(...at, RIVER) < SHORE ? 0 : ground.at(...at);
		const steel = (sides: readonly [number, number]) =>
			bars(
				line,
				sides,
				(at) => [level(at) + RAIL.high, level(at) + RAIL.top],
				STEEL,
				isInWorld
			);
		return [
			...bars(
				line,
				[-RAIL.half, RAIL.half],
				(at) => [level(at) - SUNK, level(at) + RAIL.high],
				GRAVEL,
				isInWorld
			),
			...steel([-RAIL.to, -RAIL.from]),
			...steel([RAIL.from, RAIL.to]),
		];
	});

export function pipes(ground: Heights): Solid[] {
	const isClear = (at: Point): boolean =>
		fromLine(...at, BOMB_PATH) > 260 &&
		ROADS.every(({ line }) => fromLine(...at, line) > 260) &&
		LINES_OF_RAIL.every((line) => fromLine(...at, line) > 160) &&
		isFree(at, 40);
	return PIPES.flatMap((pipe) => {
		const line = inSteps(pipe, 320);
		const posts = line.filter((at, row) => row % 2 === 0 && isClear(at));
		return [
			...bars(
				line,
				[-PIPE.half, PIPE.half],
				(at) => {
					const z = ground.at(...at);
					return [z + PIPE.low, z + PIPE.high];
				},
				{ ...DARK, bottom: FLAT }
			),
			...posts.map(([x, y]) => {
				const z = ground.at(x, y);
				const ring = (high: number): Vec[] => [
					[x - 24, y - 24, high],
					[x + 24, y - 24, high],
					[x + 24, y + 24, high],
					[x - 24, y + 24, high],
				];
				return between(ring(z - SUNK), ring(z + PIPE.low), DARK);
			}),
		];
	});
}

/** Walls and a roof of rock. A wall opens where another way goes through it. */
export function tunnels(): Solid[] {
	const rock: Skin = { lightmap: LIGHT, side: ROCK };
	return TUNNELS.flatMap(({ line, name }) => {
		const others: (readonly Point[])[] = [
			...ROADS.filter(({ from, to }) => `${from} to ${to}` !== name).map(
				(road) => road.line
			),
			...CAMPS.flatMap(({ at, gate }) => (gate ? [[at, gate]] : [])),
			...LINES_OF_RAIL,
			RIVER,
		];
		const isWall = (at: Point) =>
			others.every((way) => fromLine(...at, way) >= PASSAGE);
		const wall = (sides: readonly [number, number]) =>
			bars(line, sides, () => [-SUNK, TUNNEL.high], rock, isWall);
		return [
			...wall([TUNNEL.near, TUNNEL.far]),
			...wall([-TUNNEL.far, -TUNNEL.near]),
			...bars(
				line,
				[-TUNNEL.far, TUNNEL.far],
				() => [TUNNEL.high, TUNNEL.roof],
				rock
			),
		];
	});
}
