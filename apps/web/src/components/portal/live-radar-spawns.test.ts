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
]);
const world = { count: triangles.length / 9, triangles };
const field: Point = [1000, 1000, 40];
const beside: Point = [2100, 300, 210];
const apart: Point = [2160, 1100, 210];
const hidden: Point = [9100, 9100, 210];
const nav = [
	{ id: 1, maxX: 1980, maxY: 1980, minX: 20, minY: 20, next: [], z: 0 },
];

function shows(played: Played): boolean[] {
	const bake = bakeRadar(world, [field], 10, played);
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

	test("are left out when hidden far outside the map (#913)", () => {
		const spawns = [beside, apart, hidden];
		expect(shows({ spawns })).toEqual([true, true, true]);
		const bake = bakeRadar(world, [field], 10, { spawns });
		expect(bake.width * bake.cell).toBeLessThan(3000);
	});
});
