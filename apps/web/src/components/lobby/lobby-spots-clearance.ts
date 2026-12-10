// Whether a squad fits on a lobby spot (lobby-spots.ts): each merc's hull
// clear of the map and standing on its floor, and no two mercs in each
// other. Plain geometry in Hammer units (HU, Source's own units: z up, yaw
// in degrees from +x towards +y), so the test can check every spot of every
// map against the real map geometry (lobby-spots-world.ts) without a page.

/** A TF2 player's standing hull: 48 HU square, 82 HU tall (VEC_HULL_MIN
 * and VEC_HULL_MAX). Source never turns a hull, so it stays axis aligned
 * whatever way the squad faces. */
export const HULL_HALF_WIDTH = 24;
export const HULL_HEIGHT = 82;
/** How high a step a player walks up without a jump. Map geometry lower
 * than this over a merc's floor is ground it stands on, not a wall. */
export const STEP_HEIGHT = 18;
/** A surface a player can stand on: its normal at least this upright
 * (Source's walkable limit, about 45 degrees). */
export const WALKABLE = 0.7;
/** How far below a slot the test looks for the floor it fell short of,
 * only to say how far off it is. */
const FLOOR_SEARCH = 256;

export type Vec3 = readonly [number, number, number];

/** Map triangles: 9 numbers each (three corners, x y z), in HU, and for
 * each the index of what it belongs to in names ("world" or "prop", then
 * its material), so a clip can say what it hits. */
export interface World {
	count: number;
	names?: readonly string[];
	sources?: Uint32Array;
	triangles: Float32Array;
}

export interface Box {
	max: Vec3;
	min: Vec3;
}

/** A spot as lobby-spots.ts exports it. */
export interface SpotShape {
	id: string;
	map: string;
	origin: Vec3;
	yaw: number;
}

/** One way a squad does not fit, with the numbers to fix it. */
export interface Problem {
	detail: string;
	kind: "clips" | "crowded" | "no-floor";
	size: number;
	slot: number;
	spot: string;
}

/** Where a slot stands: the spot's origin moved forward and right by the
 * slot's offset, turned by the spot's yaw (Source's forward is (cos, sin),
 * right is (sin, -cos)). */
export function slotPoint(
	origin: Vec3,
	yaw: number,
	[forward, right]: readonly [number, number]
): Vec3 {
	const turn = (yaw * Math.PI) / 180;
	const cos = Math.cos(turn);
	const sin = Math.sin(turn);
	return [
		origin[0] + forward * cos + right * sin,
		origin[1] + forward * sin - right * cos,
		origin[2],
	];
}

/** A merc's hull standing on floor height z, from step height up, a hair
 * inside its walls so a wall it only touches is not a clip. */
export function hullBox(point: Vec3, floor: number, inset = 0.5): Box {
	const half = HULL_HALF_WIDTH - inset;
	return {
		max: [point[0] + half, point[1] + half, floor + HULL_HEIGHT - inset],
		min: [point[0] - half, point[1] - half, floor + STEP_HEIGHT],
	};
}

/** The triangles near a box (with margin), so each hull test reads a few
 * hundred triangles, not the whole map. */
export function trianglesNear(world: World, box: Box, margin: number): World {
	const out: number[] = [];
	const sources: number[] = [];
	const t = world.triangles;
	for (let i = 0; i < world.count; i += 1) {
		const o = i * 9;
		let inside = true;
		for (let axis = 0; axis < 3 && inside; axis += 1) {
			const a = t[o + axis] as number;
			const b = t[o + 3 + axis] as number;
			const c = t[o + 6 + axis] as number;
			inside =
				Math.max(a, b, c) >= (box.min[axis] as number) - margin &&
				Math.min(a, b, c) <= (box.max[axis] as number) + margin;
		}
		if (inside) {
			for (let k = 0; k < 9; k += 1) {
				out.push(t[o + k] as number);
			}
			sources.push(world.sources?.[i] ?? 0);
		}
	}
	return {
		count: out.length / 9,
		names: world.names,
		sources: Uint32Array.from(sources),
		triangles: Float32Array.from(out),
	};
}

function corner(t: Float32Array, o: number): Vec3 {
	return [t[o] as number, t[o + 1] as number, t[o + 2] as number];
}

function sub(a: Vec3, b: Vec3): Vec3 {
	return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
	return [
		a[1] * b[2] - a[2] * b[1],
		a[2] * b[0] - a[0] * b[2],
		a[0] * b[1] - a[1] * b[0],
	];
}

function dot(a: Vec3, b: Vec3): number {
	return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** Whether the three points, seen along an axis, miss the box's own
 * extent along it (a separating axis). */
function separated(points: Vec3[], axis: Vec3, half: Vec3): boolean {
	const reach =
		half[0] * Math.abs(axis[0]) +
		half[1] * Math.abs(axis[1]) +
		half[2] * Math.abs(axis[2]);
	const along = points.map((p) => dot(p, axis));
	return Math.min(...along) > reach || Math.max(...along) < -reach;
}

/** Whether a triangle cuts into a box: the separating axis test of
 * Akenine-Moller (the box's 3 axes, the triangle's normal and the 9 edge
 * crossings). */
export function triangleHitsBox(
	t: Float32Array,
	offset: number,
	box: Box
): boolean {
	const centre: Vec3 = [
		(box.min[0] + box.max[0]) / 2,
		(box.min[1] + box.max[1]) / 2,
		(box.min[2] + box.max[2]) / 2,
	];
	const half: Vec3 = sub(box.max, centre);
	const points = [0, 3, 6].map((k) => sub(corner(t, offset + k), centre));
	const [a, b, c] = points as [Vec3, Vec3, Vec3];
	const edges = [sub(b, a), sub(c, b), sub(a, c)];
	const axes: Vec3[] = [
		[1, 0, 0],
		[0, 1, 0],
		[0, 0, 1],
		cross(edges[0] as Vec3, edges[1] as Vec3),
	];
	for (const edge of edges) {
		axes.push(
			cross([1, 0, 0], edge),
			cross([0, 1, 0], edge),
			cross([0, 0, 1], edge)
		);
	}
	return !axes.some(
		(axis) =>
			(axis[0] !== 0 || axis[1] !== 0 || axis[2] !== 0) &&
			separated(points, axis, half)
	);
}

/** The floor heights straight under (x, y): every walkable triangle the
 * vertical line through it crosses, highest first. */
export function floorsUnder(world: World, x: number, y: number): number[] {
	const t = world.triangles;
	const floors: number[] = [];
	for (let i = 0; i < world.count; i += 1) {
		const o = i * 9;
		const [a, b, c] = [corner(t, o), corner(t, o + 3), corner(t, o + 6)];
		const normal = cross(sub(b, a), sub(c, a));
		const length = Math.hypot(...normal);
		if (length === 0 || Math.abs(normal[2]) / length < WALKABLE) {
			continue;
		}
		// Barycentric weights of (x, y) on the triangle seen from above.
		const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
		const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area;
		const v = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area;
		if (u >= 0 && v >= 0 && u + v <= 1) {
			floors.push(a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]));
		}
	}
	// A point on an edge two triangles share is under both: one floor.
	return floors
		.sort((p, q) => q - p)
		.filter((z, i, all) => i === 0 || (all[i - 1] as number) - z > 0.01);
}

const round = (n: number) => Math.round(n * 10) / 10;
const at = (p: Vec3) => `(${p.map(round).join(", ")})`;

/** The floor a merc at this point stands on: the highest walkable surface
 * within a step of the spot's height, else null. */
export function standingFloor(world: World, point: Vec3): number | null {
	return (
		floorsUnder(world, point[0], point[1]).find(
			(z) => Math.abs(z - point[2]) <= STEP_HEIGHT
		) ?? null
	);
}

/** Everything wrong with a squad of this size on this spot. */
export function squadProblems(
	spot: SpotShape,
	offsets: readonly (readonly [number, number])[],
	world: World
): Problem[] {
	const size = offsets.length;
	const problems: Problem[] = [];
	const points = offsets.map((offset) =>
		slotPoint(spot.origin, spot.yaw, offset)
	);
	const report = (slot: number, kind: Problem["kind"], detail: string) =>
		problems.push({ detail, kind, size, slot, spot: spot.id });
	points.forEach((point, slot) => {
		points.slice(slot + 1).forEach((other, k) => {
			const apart = Math.hypot(other[0] - point[0], other[1] - point[1]);
			if (apart < HULL_HALF_WIDTH * 2) {
				report(
					slot,
					"crowded",
					`${round(apart)} HU from slot ${slot + k + 1}, under the ${HULL_HALF_WIDTH * 2} HU hull width`
				);
			}
		});
		const near = trianglesNear(
			world,
			{
				max: [point[0], point[1], point[2] + HULL_HEIGHT],
				min: [point[0], point[1], point[2] - FLOOR_SEARCH],
			},
			HULL_HALF_WIDTH
		);
		const floor = standingFloor(near, point);
		if (floor === null) {
			const below = floorsUnder(near, point[0], point[1]).find(
				(z) => z < point[2]
			);
			report(
				slot,
				"no-floor",
				`at ${at(point)}, nearest floor below ${below === undefined ? `more than ${FLOOR_SEARCH} HU down` : `${round(point[2] - below)} HU down`}`
			);
			return;
		}
		const box = hullBox(point, floor);
		let hits = 0;
		let lowest = Number.POSITIVE_INFINITY;
		const what = new Set<string>();
		for (let i = 0; i < near.count; i += 1) {
			if (triangleHitsBox(near.triangles, i * 9, box)) {
				hits += 1;
				const name = near.names?.[near.sources?.[i] ?? -1];
				if (name) {
					what.add(name);
				}
				const o = i * 9;
				const t = near.triangles;
				lowest = Math.min(
					lowest,
					Math.max(
						box.min[2],
						Math.min(t[o + 2] as number, t[o + 5] as number, t[o + 8] as number)
					) - floor
				);
			}
		}
		if (hits > 0) {
			report(
				slot,
				"clips",
				`hull at ${at([point[0], point[1], floor])} cuts ${hits} map triangles, from ${round(lowest)} HU over its floor${what.size ? ` (${[...what].slice(0, 3).join("; ")})` : ""}`
			);
		}
	});
	return problems;
}
