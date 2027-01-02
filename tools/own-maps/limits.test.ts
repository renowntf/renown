import { describe, expect, test } from "bun:test";

import {
	type Counted,
	type Counts,
	countMap,
	LIMITS,
	NAMES,
	overLimits,
	rowsOf,
	table,
} from "./limits";
import { box, NODRAW, type Solid, TRIGGER } from "./solids";
import type { OwnMap } from "./vmf";

const cube = (x = 0): Solid => box([x, 0, 0, x + 64, 64, 64], { side: NODRAW });

const mapOf = (
	solids: Solid[],
	entities: OwnMap["entities"] = []
): OwnMap => ({
	entities,
	name: "mvm_test",
	world: { keys: { classname: "worldspawn" }, solids },
});

const full: Counts = { ...LIMITS };

describe("what TF2 can hold", () => {
	test("a map right at every limit still fits", () => {
		expect(overLimits(rowsOf(full))).toEqual([]);
	});

	for (const key of Object.keys(LIMITS) as Counted[]) {
		test(`one too many ${NAMES[key]} is named, with both numbers`, () => {
			const wrong = overLimits(rowsOf({ ...full, [key]: LIMITS[key] + 1 }));
			expect(wrong).toEqual([
				`Too many ${NAMES[key]}: ${LIMITS[key] + 1}, and TF2 takes ${LIMITS[key]} at most.`,
			]);
		});
	}

	test("a number that could not be read does not pass", () => {
		expect(
			overLimits(rowsOf({ ...full, planes: Number.NaN }))
		).toHaveLength(1);
	});

	test("the table shows each number beside its limit", () => {
		const page = table("Map", rowsOf({ ...full, displacements: 512 }));
		expect(page).toContain("| displacements | 512 | 2048 | 25% |");
	});
});

describe("counting a map", () => {
	test("two cubes side by side share the planes of four sides", () => {
		const counts = countMap(mapOf([cube(), cube(128)]));
		expect(counts.brushes).toBe(2);
		expect(counts.brushSides).toBe(12);
		// Four planes along x, two along y, two along z, each with its other side.
		expect(counts.planes).toBe(16);
	});

	test("a slanted brush also counts the straight sides the compiler adds", () => {
		const turned: Solid = {
			faces: box([0, 0, 0, 64, 64, 64], { side: NODRAW }).faces.map((face) => ({
				...face,
				points: face.points.map(
					([x, y, z]) => [x * 0.6 - y * 0.8, x * 0.8 + y * 0.6, z] as const
				),
			})),
		};
		expect(countMap(mapOf([turned])).brushSides).toBe(10);
	});

	test("func_detail and prop_static are no entities in the game, a trigger is one", () => {
		const counts = countMap(
			mapOf(
				[cube()],
				[
					{ keys: { classname: "func_detail" }, solids: [cube()] },
					{
						keys: { classname: "func_respawnroom" },
						solids: [box([0, 0, 0, 8, 8, 8], { side: TRIGGER })],
					},
					{ keys: { classname: "logic_relay", origin: "0 0 0" } },
					{ keys: { classname: "prop_static", origin: "0 0 0" } },
				]
			)
		);
		expect(counts.brushes).toBe(3);
		expect(counts.entities).toBe(3);
		expect(counts.brushModels).toBe(2);
	});

	test("something outside the engine's space is found, entities too", () => {
		expect(countMap(mapOf([cube(16_340)])).reach).toBe(16_404);
		const far = countMap(
			mapOf([cube()], [{ keys: { classname: "a", origin: "0 -17000 0" } }])
		);
		expect(overLimits(rowsOf(far))).toEqual([
			"Too many units from the middle: 17000, and TF2 takes 16384 at most.",
		]);
	});
});
