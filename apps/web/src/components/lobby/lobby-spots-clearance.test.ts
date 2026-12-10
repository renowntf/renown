import { describe, expect, test } from "bun:test";

import {
	floorsUnder,
	HULL_HALF_WIDTH,
	hullBox,
	type SpotShape,
	slotPoint,
	squadProblems,
	triangleHitsBox,
	type Vec3,
	type World,
} from "./lobby-spots-clearance";

/** A world from quads (four corners each, in order), two triangles each. */
function worldOf(quads: Vec3[][]): World {
	const out: number[] = [];
	for (const [a, b, c, d] of quads as [Vec3, Vec3, Vec3, Vec3][]) {
		out.push(...a, ...b, ...c, ...a, ...c, ...d);
	}
	return { count: out.length / 9, triangles: Float32Array.from(out) };
}

/** A level floor at height z over the square of side 2 * reach. */
const floor = (z: number, reach = 2000): Vec3[] => [
	[-reach, -reach, z],
	[reach, -reach, z],
	[reach, reach, z],
	[-reach, reach, z],
];

/** A wall across x = at, 300 HU tall, standing on z = 0. */
const wallAtX = (at: number): Vec3[] => [
	[at, -2000, 0],
	[at, 2000, 0],
	[at, 2000, 300],
	[at, -2000, 300],
];

const spot = (origin: Vec3, yaw = 0): SpotShape => ({
	id: "mvm_test:front",
	map: "mvm_test",
	origin,
	yaw,
});

/** A row of n slots, 65 HU apart (48 HU hulls with gaps). */
const row = (n: number, gap = 65): [number, number][] =>
	Array.from({ length: n }, (_, i) => [0, (i - (n - 1) / 2) * gap]);

describe("slotPoint", () => {
	test("yaw 0 faces +x, right is -y (Source)", () => {
		const point = slotPoint([100, 200, 8], 0, [10, 5]);
		expect(point[0]).toBeCloseTo(110);
		expect(point[1]).toBeCloseTo(195);
		expect(point[2]).toBe(8);
	});

	test("yaw 90 faces +y, right is +x", () => {
		const point = slotPoint([0, 0, 0], 90, [10, 5]);
		expect(point[0]).toBeCloseTo(5);
		expect(point[1]).toBeCloseTo(10);
	});
});

describe("triangleHitsBox", () => {
	const box = hullBox([0, 0, 0], 0);
	const one = (corners: Vec3[]) => Float32Array.from(corners.flat());

	test("a wall through the hull hits it", () => {
		expect(
			triangleHitsBox(
				one([
					[0, -100, 0],
					[0, 100, 0],
					[0, 0, 200],
				]),
				0,
				box
			)
		).toBe(true);
	});

	test("a wall past the hull's side misses it", () => {
		const x = HULL_HALF_WIDTH + 1;
		expect(
			triangleHitsBox(
				one([
					[x, -100, 0],
					[x, 100, 0],
					[x, 0, 200],
				]),
				0,
				box
			)
		).toBe(false);
	});

	test("the floor it stands on and a step below step height miss it", () => {
		expect(
			triangleHitsBox(
				one([
					[-100, -100, 0],
					[100, -100, 0],
					[0, 100, 0],
				]),
				0,
				box
			)
		).toBe(false);
		expect(
			triangleHitsBox(
				one([
					[-100, -100, 17],
					[100, -100, 17],
					[0, 100, 17],
				]),
				0,
				box
			)
		).toBe(false);
	});

	test("a slanted beam crossing only the box's middle hits it", () => {
		expect(
			triangleHitsBox(
				one([
					[-200, 0, 40],
					[200, 0, 60],
					[0, 1, 50],
				]),
				0,
				box
			)
		).toBe(true);
	});

	test("a ceiling over the hull's head misses it", () => {
		expect(
			triangleHitsBox(
				one([
					[-100, -100, 90],
					[100, -100, 90],
					[0, 100, 90],
				]),
				0,
				box
			)
		).toBe(false);
	});
});

describe("floorsUnder", () => {
	test("finds every level floor under a point, highest first", () => {
		const world = worldOf([floor(0), floor(128, 50)]);
		expect(floorsUnder(world, 0, 0)).toEqual([128, 0]);
		expect(floorsUnder(world, 100, 0)).toEqual([0]);
	});

	test("skips walls and too steep slopes", () => {
		const world = worldOf([
			wallAtX(0),
			[
				[-10, -10, 0],
				[10, -10, 40],
				[10, 10, 40],
				[-10, 10, 0],
			],
		]);
		expect(floorsUnder(world, 0, 0)).toEqual([]);
	});
});

describe("squadProblems", () => {
	test("a squad of ten on open ground fits", () => {
		const world = worldOf([floor(0)]);
		expect(squadProblems(spot([0, 0, 0]), row(10), world)).toEqual([]);
	});

	test("a wall in the row is a clip, with the slot and numbers", () => {
		const world = worldOf([floor(0), wallAtX(10)]);
		const problems = squadProblems(spot([0, 0, 0], 90), row(3), world);
		// Yaw 90: right is +x, so the slots stand at x = -65, 0 and 65.
		expect(problems.map((p) => [p.kind, p.slot])).toEqual([["clips", 1]]);
		expect(problems[0]?.detail).toContain("HU over its floor");
	});

	test("a slot off a ledge has no floor and says how far down", () => {
		const world = worldOf([
			floor(0),
			[
				[100, -2000, -64],
				[2000, -2000, -64],
				[2000, 2000, -64],
				[100, 2000, -64],
			],
		]);
		const ledge = worldOf([
			[
				[-2000, -2000, 0],
				[60, -2000, 0],
				[60, 2000, 0],
				[-2000, 2000, 0],
			],
			[
				[60, -2000, -64],
				[2000, -2000, -64],
				[2000, 2000, -64],
				[60, 2000, -64],
			],
		]);
		expect(squadProblems(spot([0, 0, 0], 90), row(3), world)).toEqual([]);
		const problems = squadProblems(spot([0, 0, 0], 90), row(3), ledge);
		expect(problems).toHaveLength(1);
		expect(problems[0]).toMatchObject({ kind: "no-floor", slot: 2 });
		expect(problems[0]?.detail).toContain("64 HU down");
	});

	test("mercs closer than a hull's width are crowded", () => {
		const world = worldOf([floor(0)]);
		const problems = squadProblems(spot([0, 0, 0]), row(2, 40), world);
		expect(problems.map((p) => p.kind)).toEqual(["crowded"]);
	});

	test("a spot sunk into the floor has no floor within a step", () => {
		const world = worldOf([floor(0)]);
		const problems = squadProblems(spot([0, 0, -40]), row(1), world);
		expect(problems.map((p) => p.kind)).toEqual(["no-floor"]);
	});
});
