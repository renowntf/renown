// What joins the places of the world: roads, rails, pipelines, the river, and
// where robots and players come from. The VMF and the plan both read this.

import type { Point } from "../solids";
import { type PlaceKey, placeAt } from "./places";

/** The ground goes this far from the middle, each way. The engine ends at 16384. */
export const WORLD_HALF = 15_360;
/** The canyon wall all around starts here. */
export const RIM = 14_650;
export const ROAD_WIDTH = 320;
export const RIVER_WIDTH = 560;
/** What an average class walks in a second. */
export const WALK_SPEED = 300;

/** A bend through all the points, without corners (Catmull-Rom). */
export function bend(points: readonly Point[], steps = 10): Point[] {
	const line: Point[] = [];
	const pick = (at: number): Point =>
		points[Math.min(points.length - 1, Math.max(0, at))] as Point;
	for (let leg = 0; leg < points.length - 1; leg++) {
		const [a, b, c, d] = [pick(leg - 1), pick(leg), pick(leg + 1), pick(leg + 2)];
		for (let step = 0; step < steps; step++) {
			const t = step / steps;
			const along = (axis: 0 | 1) =>
				0.5 *
				(2 * b[axis] +
					(c[axis] - a[axis]) * t +
					(2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis]) * t * t +
					(3 * b[axis] - a[axis] - 3 * c[axis] + d[axis]) * t * t * t);
			line.push([along(0), along(1)]);
		}
	}
	line.push(pick(points.length - 1));
	return line;
}

export function lengthOf(line: readonly Point[]): number {
	return line
		.slice(1)
		.reduce(
			(sum, [x, y], row) =>
				sum + Math.hypot(x - (line[row]?.[0] ?? x), y - (line[row]?.[1] ?? y)),
			0
		);
}

/** The spot and the way the line runs (degrees), at a part of its length. */
export function along(
	line: readonly Point[],
	part: number
): { at: Point; degrees: number } {
	let left = lengthOf(line) * part;
	for (const [row, a] of line.entries()) {
		const b = line[row + 1];
		if (!b) {
			break;
		}
		const leg = Math.hypot(b[0] - a[0], b[1] - a[1]);
		if (left <= leg && leg > 0) {
			const t = left / leg;
			return {
				at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
				degrees: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI,
			};
		}
		left -= leg;
	}
	return { at: line.at(-1) ?? [0, 0], degrees: 0 };
}

export interface Road {
	from: PlaceKey;
	line: Point[];
	to: PlaceKey;
	/** The part of the road, 0 to 1, that runs under a hill. */
	tunnel?: readonly [number, number];
}

const road = (
	from: PlaceKey,
	to: PlaceKey,
	via: Point[],
	tunnel?: readonly [number, number]
): Road => ({
	from,
	line: bend([placeAt(from), ...via, placeAt(to)]),
	to,
	tunnel,
});

// 2Fort's roads come in through the gate of their own fort.
const NORTH_GATE: Point[] = [
	[-5800, 7300],
	[-5800, 6300],
];
const SOUTH_GATE: Point[] = [
	[-5800, 3100],
	[-5800, 4100],
];

export const ROADS: readonly Road[] = [
	road("thunder", "gravelpit", [
		[7300, 11_300],
		[7500, 8900],
		[6400, 6700],
	]),
	road("harvest", "viaduct", [
		[-12_300, 8900],
		[-11_000, 11_200],
		[-7700, 12_500],
		[-5200, 11_900],
	]),
	road("thunder", "sawmill", [
		[7300, 12_900],
		[10_100, 12_700],
		[12_700, 11_200],
		[11_700, 8700],
	]),
	road("viaduct", "thunder", [
		[-1700, 11_500],
		[1300, 11_400],
		[3400, 12_200],
	]),
	road("viaduct", "2fort", [[-4700, 9600], ...NORTH_GATE], [0.3, 0.5]),
	road("badlands", "2fort", [
		[-1500, 1100],
		[-4300, 2100],
		...SOUTH_GATE,
	]),
	road("harvest", "2fort", [[-8900, 7700], ...NORTH_GATE]),
	road("harvest", "granary", [
		[-11_900, 4600],
		[-13_000, 2600],
		[-12_100, 900],
	]),
	road("granary", "well", [
		[-10_400, -2400],
		[-8600, -4100],
	]),
	road("granary", "badlands", [
		[-9000, -1400],
		[-5500, 300],
		[-2500, -700],
	]),
	road("well", "badlands", [
		[-5200, -4000],
		[-3900, -2100],
		[-1900, -1500],
	]),
	road("well", "hightower", [
		[-7000, -7300],
		[-9300, -8600],
	]),
	road(
		"hightower",
		"badwater",
		[
			[-8000, -12_100],
			[-4700, -10_900],
			[-1900, -12_200],
		],
		[0.44, 0.55]
	),
	road(
		"badlands",
		"badwater",
		[
			[150, -2400],
			[-900, -5000],
			[1300, -8300],
			[1100, -10_400],
		],
		[0.5, 0.6]
	),
	road("gravelpit", "badlands", [
		[4900, 3200],
		[4300, 1450],
		[2200, 1250],
	]),
	road(
		"gravelpit",
		"sawmill",
		[
			[7600, 4700],
			[9600, 6000],
		],
		[0.38, 0.55]
	),
	road("sawmill", "upward", [
		[11_900, 4300],
		[10_500, 1900],
		[11_500, 300],
	]),
	road("upward", "badlands", [
		[9300, -1900],
		[5600, -300],
		[2800, -600],
	]),
	road(
		"upward",
		"goldrush",
		[
			[11_350, -3900],
			[10_300, -5900],
			[11_100, -7600],
		],
		[0.4, 0.55]
	),
	road("goldrush", "dustbowl", [
		[9400, -8900],
		[7300, -6700],
	]),
	road(
		"dustbowl",
		"badlands",
		[
			[4400, -4100],
			[2000, -2100],
		],
		[0.3, 0.45]
	),
	road("dustbowl", "badwater", [
		[5300, -8000],
		[3900, -10_300],
	]),
	road("goldrush", "badwater", [
		[10_700, -10_900],
		[7700, -13_000],
		[4300, -12_200],
	]),
];

/** From the dam, through 2Fort, out of the world in the west. Ankle deep. */
export const RIVER: Point[] = bend([
	[5300, 11_050],
	[4700, 9500],
	[2300, 9300],
	[700, 7300],
	[-1700, 7500],
	[-3300, 5600],
	[-5000, 5200],
	[-6600, 5200],
	[-8300, 4500],
	[-8800, 2700],
	[-7500, 900],
	[-7200, -1100],
	[-8300, -2800],
	[-10_600, -4700],
	[-12_600, -5100],
	[-15_500, -6500],
]);

/** Where a road or a rail goes over the river. */
export interface Bridge {
	at: Point;
	degrees: number;
	name: string;
}

export const LINES_OF_RAIL: readonly Point[][] = [
	bend([
		[-15_500, 2300],
		[-13_900, -1500],
		[-12_000, -2300],
		[-9600, -3000],
		[-7600, -5200],
		[-5600, -6650],
		[-3200, -8300],
		[-1700, -10_300],
		[1000, -11_500],
		[3600, -11_200],
		[6400, -11_700],
		[9600, -11_200],
		[11_750, -9700],
		[11_700, -7900],
		[12_300, -6000],
		[12_500, -4200],
		[12_300, -2500],
	]),
	bend([
		[12_560, 5480],
		[10_300, 5200],
		[8600, 4300],
		[6800, 4000],
		[6000, 2300],
		[4900, 500],
		[2700, 600],
		[1000, 640],
	]),
];

/** Big pipes on posts, high enough to walk under with a tank. */
export const PIPES: readonly Point[][] = [
	bend([
		[-10_200, 250],
		[-8800, 300],
		[-5900, 1250],
		[-3300, 900],
		[-1900, 1900],
		[300, 2500],
		[2700, 4300],
		[4880, 5450],
	]),
	bend([
		[2150, -12_650],
		[3100, -9900],
		[2900, -7600],
		[4100, -6500],
	]),
];

export interface Spot {
	at: Point;
	/** Where its own path meets a road. */
	gate?: Point;
	label: string;
	note: string;
}

/** Robots come from here. Each has a path of its own to a road. */
export const CAMPS: readonly Spot[] = [
	{ at: [9500, 7900], gate: [9600, 6000], label: "R1", note: "east" },
	{ at: [1200, 13_200], gate: [1300, 11_400], label: "R2", note: "north" },
	{ at: [-13_300, -7900], gate: [-9300, -8600], label: "R3", note: "south-west" },
	{ at: [13_400, -5900], gate: [10_300, -5900], label: "R4", note: "south-east" },
	{ at: [-13_500, 12_300], gate: [-11_000, 11_200], label: "R5", note: "north-west" },
];

/** Players start here. The first one is the base of the test wave. */
export const STARTS: readonly Spot[] = [
	{ at: [1000, -13_500], label: "S1", note: "Badwater, used by the test wave" },
	{ at: [-12_550, 7560], label: "S2", note: "Harvest" },
	{ at: [-4700, 11_250], label: "S3", note: "Viaduct" },
	{ at: [12_750, -2520], label: "S4", note: "Upward" },
];

export const HATCH: Point = [1000, -12_750];

const TEST_ROADS = (from: PlaceKey, to: PlaceKey): Point[] => {
	const found = ROADS.find((one) => one.from === from && one.to === to);
	if (!found) {
		throw new Error(`no road from ${from} to ${to}`);
	}
	return found.line;
};

/** The bomb: camp R1, Gravel Pit, Badlands, Badwater's hatch. */
export const BOMB_PATH: readonly Point[] = [
	[9500, 7900],
	...[...TEST_ROADS("gravelpit", "sawmill")]
		.reverse()
		.filter(([x]) => x < 9700),
	...TEST_ROADS("gravelpit", "badlands"),
	...TEST_ROADS("badlands", "badwater"),
	HATCH,
];

/** The tank joins the bomb path in Badlands: all the way would take too long. */
export const TANK_START: Point = placeAt("badlands");

/** Where frame rate and server load are read while a full wave runs. */
export const MEASURES: readonly Spot[] = [
	{ at: [900, -330], label: "M1", note: "Badlands: seven roads meet" },
	{ at: [1600, -12_350], label: "M2", note: "the hatch: the whole wave arrives" },
	{ at: [-5000, 5200], label: "M3", note: "2Fort's bridge: along the river" },
	{ at: [12_700, -900], label: "M4", note: "on Upward's cliff: farthest view" },
	{ at: [-5350, -6600], label: "M5", note: "Well: along the rails" },
	{ at: [8950, 8450], label: "M6", note: "camp R1: the wave starts" },
];

/**
 * The most of the map that may be drawn from a spot, 0 to 1, in the finished
 * map. Badlands is where all robots and most players pass. Without its mesas
 * 32% was in sight there, and from the next spot, the hatch, 22%. With them
 * the plan gives about 17%. At 25% the crossing is hardly heavier than the
 * hatch, and a compile in which the mesas hide nothing fails.
 */
export const MOST_SEEN: Readonly<Record<string, number>> = { M1: 0.25 };

/** Crops, in the west. Open ground. */
export const FIELDS: readonly { at: Point; size: Point; turn: number }[] = [
	{ at: [-13_300, 4300], size: [1300, 1500], turn: 8 },
	{ at: [-10_300, 4700], size: [1500, 1300], turn: -6 },
	{ at: [-10_500, 2300], size: [1500, 1500], turn: -8 },
];

/** Every spot where a road or a rail crosses the river. */
export function bridges(): Bridge[] {
	const found: Bridge[] = [];
	const lines = [
		...ROADS.map((one) => ({ line: one.line, name: "road" })),
		...LINES_OF_RAIL.map((line) => ({ line, name: "rail" })),
	];
	for (const { line, name } of lines) {
		for (const [row, a] of line.entries()) {
			const b = line[row + 1];
			for (const [leg, c] of RIVER.entries()) {
				const d = RIVER[leg + 1];
				const at = b && d && crossing(a, b, c, d);
				if (at && !found.some((one) => near(one.at, at, 120))) {
					const degrees = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
					found.push({ at, degrees, name });
				}
			}
		}
	}
	return found;
}

const near = (a: Point, b: Point, far: number) =>
	Math.hypot(a[0] - b[0], a[1] - b[1]) < far;

function crossing(a: Point, b: Point, c: Point, d: Point): Point | null {
	const [rx, ry, sx, sy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
	const turn = rx * sy - ry * sx;
	if (Math.abs(turn) < 1e-9) {
		return null;
	}
	const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / turn;
	const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / turn;
	return t >= 0 && t < 1 && u >= 0 && u < 1
		? [a[0] + rx * t, a[1] + ry * t]
		: null;
}
