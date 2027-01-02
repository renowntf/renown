// Convex solids for our own maps, in Hammer units: +x east, +y north, +z up.
// Every shape is worked out here from numbers in this repo. Nothing is read
// from a map file, Valve's or anybody's.

export type Vec = readonly [x: number, y: number, z: number];
export type Point = readonly [x: number, y: number];
/** x0, y0, z0, x1, y1, z1 */
export type Box = readonly [number, number, number, number, number, number];

export interface Displacement {
	/** 0 shows the blend material's first texture, 255 its second. */
	alphas: number[][];
	/** Height over the face, rows from south to north, west to east in each. */
	heights: number[][];
	start: Vec;
}

export interface Face {
	displacement?: Displacement;
	/** Units of wall for one luxel of its light map. */
	lightmap: number;
	material: string;
	/** Corners, counterclockwise seen from outside. */
	points: Vec[];
	scale: number;
}

export interface Solid {
	faces: Face[];
}

/** The material of each face, by the way it looks. */
export interface Skin {
	bottom?: string;
	lightmap?: number;
	scale?: number;
	side: string;
	top?: string;
}

export const NODRAW = "tools/toolsnodraw";
export const SKYBOX = "tools/toolsskybox";
export const TRIGGER = "tools/toolstrigger";
export const PLAYER_CLIP = "tools/toolsplayerclip";

const LEVEL = 0.7;

const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];

export function unit(v: Vec): Vec {
	const length = Math.hypot(...v);
	return [v[0] / length, v[1] / length, v[2] / length];
}

export function middle(points: readonly Vec[]): Vec {
	const sum = [0, 0, 0];
	for (const point of points) {
		sum[0] = (sum[0] ?? 0) + point[0];
		sum[1] = (sum[1] ?? 0) + point[1];
		sum[2] = (sum[2] ?? 0) + point[2];
	}
	const [x = 0, y = 0, z = 0] = sum.map((value) => value / points.length);
	return [x, y, z];
}

/** The way a face looks (Newell's method: every corner counts). */
export function normalOf(points: readonly Vec[]): Vec {
	const origin = points[0];
	if (!origin) {
		throw new Error("a face without corners");
	}
	let sum: Vec = [0, 0, 0];
	for (const [row, point] of points.entries()) {
		const next = points[(row + 1) % points.length] ?? origin;
		const part = cross(minus(point, origin), minus(next, origin));
		sum = [sum[0] + part[0], sum[1] + part[1], sum[2] + part[2]];
	}
	return unit(sum);
}

/** The texture axes of a face: level ones from above, the rest upright. */
export function textureAxes(normal: Vec): { u: Vec; v: Vec } {
	if (Math.abs(normal[2]) > LEVEL) {
		return { u: [1, 0, 0], v: [0, -1, 0] };
	}
	const u = unit([-normal[1], normal[0], 0]);
	const down: Vec = [
		normal[0] * normal[2],
		normal[1] * normal[2],
		normal[2] * normal[2] - 1,
	];
	return { u, v: unit(down) };
}

function skinOf(skin: Skin, normal: Vec): string {
	if (normal[2] > LEVEL) {
		return skin.top ?? skin.side;
	}
	return normal[2] < -LEVEL ? (skin.bottom ?? skin.side) : skin.side;
}

/** The solid between two rings with as many corners, corner to corner. */
export function between(
	from: readonly Vec[],
	to: readonly Vec[],
	skin: Skin
): Solid {
	const rings: Vec[][] = [[...from], [...to]];
	for (const [row, corner] of from.entries()) {
		const next = (row + 1) % from.length;
		const [b, c, d] = [from[next], to[next], to[row]];
		if (!(b && c && d)) {
			throw new Error("two rings with different numbers of corners");
		}
		rings.push([corner, b, c, d]);
	}
	const centre = middle([...from, ...to]);
	return {
		faces: rings.map((ring) => {
			const inward = dot(normalOf(ring), minus(middle(ring), centre)) < 0;
			const points = inward ? ring.reverse() : ring;
			return {
				lightmap: skin.lightmap ?? 16,
				material: skinOf(skin, normalOf(points)),
				points,
				scale: skin.scale ?? 0.25,
			};
		}),
	};
}

const at = (ring: readonly Point[], z: number): Vec[] =>
	ring.map(([x, y]) => [x, y, z]);

export function box(size: Box, skin: Skin): Solid {
	const [x0, y0, z0, x1, y1, z1] = size;
	if (x0 >= x1 || y0 >= y1 || z0 >= z1) {
		throw new Error(`a box with no room in it: ${size.join(" ")}`);
	}
	const ring: Point[] = [
		[x0, y0],
		[x1, y0],
		[x1, y1],
		[x0, y1],
	];
	return between(at(ring, z0), at(ring, z1), skin);
}

/** A level ring at two heights, the upper one drawn in by `inset` (0 to 1). */
export function frustum(
	ring: readonly Point[],
	centre: Point,
	heights: readonly [number, number],
	scales: readonly [number, number],
	skin: Skin
): Solid {
	const drawn = (scale: number): Point[] =>
		ring.map(([x, y]) => [
			centre[0] + (x - centre[0]) * scale,
			centre[1] + (y - centre[1]) * scale,
		]);
	return between(
		at(drawn(scales[0]), heights[0]),
		at(drawn(scales[1]), heights[1]),
		skin
	);
}

/** A profile of [along, height] pushed out to both sides of a line. */
export function extrude(
	profile: readonly Point[],
	origin: Point,
	degrees: number,
	width: number,
	skin: Skin
): Solid {
	const turn = (degrees * Math.PI) / 180;
	const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
	const side = (offset: number): Vec[] =>
		profile.map(([along, z]) => [
			origin[0] + along * cos - offset * sin,
			origin[1] + along * sin + offset * cos,
			z,
		]);
	return between(side(-width / 2), side(width / 2), skin);
}

/** The corners of the smallest convex ring around the points, in order. */
export function hull(points: readonly Point[]): Point[] {
	const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const half = (list: readonly Point[]): Point[] => {
		const chain: Point[] = [];
		for (const point of list) {
			while (chain.length > 1) {
				const [a, b] = chain.slice(-2);
				if (!(a && b)) {
					break;
				}
				const turn =
					(b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]);
				if (turn > 0) {
					break;
				}
				chain.pop();
			}
			chain.push(point);
		}
		return chain.slice(0, -1);
	};
	return [...half(sorted), ...half(sorted.reverse())];
}

/** Numbers from 0 to 1 that are the same on every run. */
export function dice(seed: number): () => number {
	let state = seed;
	return () => {
		state = (state * 48_271) % 2_147_483_647;
		return state / 2_147_483_647;
	};
}
