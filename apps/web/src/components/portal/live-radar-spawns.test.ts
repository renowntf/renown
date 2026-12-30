import { describe, expect, test } from "bun:test";

import {
	bakeRadar,
	CELL_EDGE,
	type Played,
	type Point,
} from "../../../scripts/map-radar/bake";

// The live radar must show the rooms robots spawn in (#866). They only drop
// out of them, so nothing gets in from outside, and a map's nav mesh often
// leaves them out: the map's spawn points are what the picture has them from.

/** A flat floor of two triangles, from above, at height z. */
function floor(x: number, y: number, wide: number, z: number): number[] {
	const [a, b, c, d] = [
		[x, y, z],
		[x + wide, y, z],
		[x + wide, y + wide, z],
		[x, y + wide, z],
	] as [number[], number[], number[], number[]];
	return [...a, ...b, ...c, ...a, ...c, ...d];
}

const triangles = Float32Array.from([
	// The field, a room with a drop onto it, and one across a gap.
	...floor(0, 0, 2000, 0),
	...floor(2000, 200, 200, 200),
	...floor(2060, 1000, 200, 200),
	// A room hidden far outside the map.
	...floor(9000, 9000, 200, 200),
	// One not as far to the side, but far below.
	...floor(3500, 3500, 200, -9000),
]);
const world = { count: triangles.length / 9, triangles };
// The same with an arena larger than the field far away, as Doomsday has.
const more = Float32Array.from([...triangles, ...floor(12_000, 0, 3000, 0)]);
const withArena = { count: more.length / 9, triangles: more };
const arena: Point = [13_000, 1000, 40];
const field: Point = [1000, 1000, 40];
const beside: Point = [2100, 300, 210];
const apart: Point = [2160, 1100, 210];
const hidden: Point = [9100, 9100, 210];
const below: Point = [3600, 3600, -8990];
const nav = [
	{ id: 1, maxX: 1980, maxY: 1980, minX: 20, minY: 20, next: [], z: 0 },
];

function shows(played: Played, map = world): boolean[] {
	const bake = bakeRadar(map, [field], 10, played);
	return [field, beside, apart].map(([x, y]) => {
		const c = Math.floor((x - bake.x0) / bake.cell);
		const r = Math.floor((bake.y0 - y) / bake.cell);
		return (
			c < bake.width && (bake.cells[r * bake.width + c] as number) >= CELL_EDGE
		);
	});
}

describe("spawn rooms on the live radar", () => {
	test("are missed without the spawn points", () => {
		expect(shows({})).toEqual([true, false, false]);
		expect(shows({ nav })).toEqual([true, false, false]);
	});

	test("are drawn where the nav mesh leaves them out", () => {
		expect(shows({ nav, spawns: [beside, apart] })).toEqual([true, true, true]);
	});

	test("are drawn on a map with no nav mesh", () => {
		expect(shows({ spawns: [beside, apart] })).toEqual([true, true, true]);
	});

	test("are drawn when an arena far away is larger than the map (#913)", () => {
		const spawns = [beside, apart, arena];
		expect(shows({ spawns }, withArena)).toEqual([true, true, true]);
	});

	test("are left out when hidden far outside the map (#913)", () => {
		for (const far of [hidden, below]) {
			const spawns = [beside, apart, far];
			expect(shows({ spawns })).toEqual([true, true, true]);
			const bake = bakeRadar(world, [field], 10, { spawns });
			expect(bake.width * bake.cell).toBeLessThan(3000);
		}
	});
});
