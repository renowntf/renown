// What a map of TF2 can hold, and how much of it a map of ours takes. The
// numbers are the MAX_MAP_ ones of the Source SDK's public/bspfile.h and the
// 2048 networked entities of public/const.h. Compile tools that take more
// exist, but TF2 itself still reads the map with these.

import { normalOf, type Solid, type Vec } from "./solids";
import type { Entity, OwnMap } from "./vmf";

/** The engine has no space past this, each way from the middle. */
export const WORLD_REACH = 16_384;

export const LIMITS = {
	brushes: 8192,
	brushModels: 1024,
	brushSides: 65_536,
	displacements: 2048,
	entities: 2048,
	planes: 65_536,
	reach: WORLD_REACH,
} as const;

export type Counted = keyof typeof LIMITS;
export type Counts = Record<Counted, number>;

export const NAMES: Record<Counted, string> = {
	brushes: "brushes",
	brushModels: "brush models",
	brushSides: "brush sides",
	displacements: "displacements",
	entities: "entities at map start",
	planes: "planes",
	reach: "units from the middle",
};

/** The compiler puts these back into the world: no entity is left of them. */
const INTO_THE_WORLD = new Set(["func_detail", "prop_static"]);

const AXES: readonly Vec[] = [
	[1, 0, 0],
	[-1, 0, 0],
	[0, 1, 0],
	[0, -1, 0],
	[0, 0, 1],
	[0, 0, -1],
];

const isSame = (a: Vec, b: Vec): boolean =>
	a.every((value, axis) => Math.abs(value - (b[axis] as number)) < 1e-5);

/** One name for a plane and for the one that looks the other way. */
function planeKey(normal: Vec, far: number): string {
	const first = normal.find((value) => Math.abs(value) > 1e-5) ?? 1;
	const way = first < 0 ? -1 : 1;
	// Adding 0 turns -0 into 0.
	const parts = normal.map((value) => (way * value + 0).toFixed(5));
	return [...parts, (way * far + 0).toFixed(2)].join(" ").replace(/-(0\.0+)(?= |$)/g, "$1");
}

/**
 * The sides of a brush as the compiler keeps them: every brush also gets a
 * side for each of the six axes it has none for. It adds a few more on
 * slanted edges, which only the finished map tells (bsp.ts).
 */
function sidesOf(solid: Solid, planes: Set<string>): number {
	const corners = solid.faces.flatMap(({ points }) => points);
	const normals = solid.faces.map(({ points }) => {
		const normal = normalOf(points);
		const [x, y, z] = points[0] as Vec;
		planes.add(
			planeKey(normal, normal[0] * x + normal[1] * y + normal[2] * z)
		);
		return normal;
	});
	const missing = AXES.filter(
		(axis) => !normals.some((normal) => isSame(normal, axis))
	);
	for (const axis of missing) {
		const far = Math.max(
			...corners.map(([x, y, z]) => axis[0] * x + axis[1] * y + axis[2] * z)
		);
		planes.add(planeKey(axis, far));
	}
	return normals.length + missing.length;
}

function reachOf(map: OwnMap): number {
	let most = 0;
	const see = (at: readonly number[]) => {
		for (const value of at) {
			most = Math.max(most, Math.abs(value));
		}
	};
	for (const entity of [map.world, ...map.entities]) {
		if (entity.keys.origin !== undefined) {
			see(String(entity.keys.origin).split(" ").map(Number));
		}
		for (const { faces } of entity.solids ?? []) {
			for (const { displacement, points } of faces) {
				points.forEach(see);
				if (displacement) {
					const top = Math.max(...displacement.heights.flat());
					see([displacement.start[2] + top]);
				}
			}
		}
	}
	return most;
}

/** What a map takes of each limit, read from its source. */
export function countMap(map: OwnMap): Counts {
	const planes = new Set<string>();
	const stay = map.entities.filter(
		({ keys }) => !INTO_THE_WORLD.has(String(keys.classname))
	);
	const holders: Entity[] = [map.world, ...map.entities];
	const solids = holders.flatMap((one) => one.solids ?? []);
	return {
		brushes: solids.length,
		// The world itself is the first model.
		brushModels: 1 + stay.filter((one) => one.solids?.length).length,
		brushSides: solids.reduce((sum, solid) => sum + sidesOf(solid, planes), 0),
		displacements: solids.reduce(
			(sum, { faces }) =>
				sum + faces.filter((face) => face.displacement).length,
			0
		),
		// The world is an entity too.
		entities: 1 + stay.length,
		// The compiler keeps each plane and the one that looks back.
		planes: planes.size * 2,
		reach: reachOf(map),
	};
}

export interface Row {
	limit: number;
	name: string;
	value: number;
}

export const rowsOf = (counts: Counts): Row[] =>
	(Object.keys(LIMITS) as Counted[]).map((key) => ({
		limit: LIMITS[key],
		name: NAMES[key],
		value: counts[key],
	}));

/** One sentence for each limit that is passed. Empty when the map fits. */
export const overLimits = (rows: readonly Row[]): string[] =>
	rows
		.filter(({ limit, value }) => !(value <= limit))
		.map(
			({ limit, name, value }) =>
				`Too many ${name}: ${value}, and TF2 takes ${limit} at most.`
		);

/** The numbers beside their limits, as a Markdown table. */
export function table(title: string, rows: readonly Row[]): string {
	return [
		`| ${title} | Used | Limit | Share |`,
		"| --- | ---: | ---: | ---: |",
		...rows.map(
			({ limit, name, value }) =>
				`| ${name} | ${value} | ${limit} | ${Math.round((value / limit) * 100)}% |`
		),
	].join("\n");
}
