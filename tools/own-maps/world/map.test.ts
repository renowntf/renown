import { describe, expect, test } from "bun:test";

import { countMap, overLimits, rowsOf } from "../limits";
import { type Point, SKYBOX, type Solid, type Vec } from "../solids";
import { fromLine } from "../terrain";
import { type Entity, toVmf } from "../vmf";
import { bars, blocksOf, decks, tunnels } from "./blocks";
import { lookOf } from "./looks";
import { makeMap, tankLine } from "./map";
import { missionText, MOST_ROBOTS, mostAtOnce } from "./mission";
import { PLACES, type Place } from "./places";
import {
	CAMPS,
	HATCH,
	MEASURES,
	RIVER,
	ROAD_WIDTH,
	ROADS,
	STARTS,
} from "./routes";

const map = makeMap();
const level = { at: () => 0 };

const named = (classname: string): Entity[] =>
	map.entities.filter(({ keys }) => keys.classname === classname);

const spotOf = ({ keys }: Entity): Vec => {
	const [x = 0, y = 0, z = 0] = String(keys.origin).split(" ").map(Number);
	return [x, y, z];
};

const pointsOf = (solid: Solid): Vec[] =>
	solid.faces.flatMap(({ points }) => points);

const middleOf = (solid: Solid): Point => {
	const points = pointsOf(solid);
	return [
		points.reduce((sum, [x]) => sum + x, 0) / points.length,
		points.reduce((sum, [, y]) => sum + y, 0) / points.length,
	];
};

/** Is a spot inside a solid? Every face has it on its back. */
const holds = (solid: Solid, at: Vec): boolean =>
	solid.faces.every(({ points }) => {
		const [a, b, c] = points as [Vec, Vec, Vec];
		const [u, v, w] = [b, c, at].map(
			(one) => [one[0] - a[0], one[1] - a[1], one[2] - a[2]] as const
		) as [Vec, Vec, Vec];
		return (
			(u[1] * v[2] - u[2] * v[1]) * w[0] +
				(u[2] * v[0] - u[0] * v[2]) * w[1] +
				(u[0] * v[1] - u[1] * v[0]) * w[2] <
			0
		);
	});

describe("the map", () => {
	test("it fits in TF2", () => {
		expect(overLimits(rowsOf(countMap(map)))).toEqual([]);
	});

	test("the ground is 30 by 30 tiles that share the heights of their edges", () => {
		const tops = map.world.solids.flatMap(({ faces }) =>
			faces.flatMap(({ displacement }) => displacement ?? [])
		);
		expect(tops).toHaveLength(900);
		const edges = new Map<string, number>();
		for (const { heights, start } of tops) {
			expect(heights).toHaveLength(9);
			for (const [row, line] of heights.entries()) {
				expect(line).toHaveLength(9);
				for (const [column, height] of line.entries()) {
					expect(height).toBeGreaterThan(0);
					const key = `${start[0] + column * 128} ${start[1] + row * 128}`;
					expect(edges.get(key) ?? height).toBe(height);
					edges.set(key, height);
				}
			}
		}
		expect(edges.size).toBe(241 * 241);
	});

	test("roads and the river bed show dirt, the land beside them does not", () => {
		const roads = ROADS.map(({ line }) => line);
		let [dirt, beside] = [0, 0];
		for (const { displacement } of map.world.solids.flatMap(
			({ faces }) => faces
		)) {
			for (const [row, alphas] of (displacement?.alphas ?? []).entries()) {
				for (const [column, alpha] of alphas.entries()) {
					const [x0 = 0, y0 = 0] = displacement?.start ?? [];
					const at: Point = [x0 + column * 128, y0 + row * 128];
					const road = Math.min(...roads.map((line) => fromLine(...at, line)));
					const river = fromLine(...at, RIVER);
					if (road < 130 || river < 300) {
						expect(alpha).toBe(0);
						dirt += 1;
					} else if (
						road > 340 &&
						river > 430 &&
						PLACES.every(
							(place) =>
								Math.hypot(at[0] - place.at[0], at[1] - place.at[1]) >
								place.radius
						)
					) {
						expect(alpha).toBe(255);
						beside += 1;
					}
				}
			}
		}
		expect(Math.min(dirt, beside)).toBeGreaterThan(1000);
	});

	test("the sky inside the hills leaves every place, camp and start open", () => {
		const sky = map.world.solids.filter(({ faces }) =>
			faces.every(({ material }) => material === SKYBOX)
		);
		expect(sky.length).toBeGreaterThan(5);
		for (const { at } of [...PLACES, ...CAMPS, ...STARTS, ...MEASURES]) {
			expect(sky.some((solid) => holds(solid, [...at, 500]))).toBe(false);
		}
	});

	test("every place without a look has all its grey blocks", () => {
		const grey = named("func_detail").flatMap(({ solids }) => solids ?? []);
		const places = PLACES.filter((place) => !lookOf(place));
		const parts = places.reduce((sum, { parts: own }) => sum + own.length, 0);
		expect(grey.length).toBeGreaterThan(parts);
		for (const place of places) {
			for (const block of blocksOf(level, place)) {
				const [x, y] = middleOf(block);
				expect(
					grey.some((one) => {
						const at = middleOf(one);
						return Math.hypot(at[0] - x, at[1] - y) < 1;
					})
				).toBe(true);
			}
		}
	});

	test("a place that moves in the plan takes its blocks along", () => {
		const place = PLACES[0] as Place;
		const moved = { ...place, at: [place.at[0] + 500, place.at[1]] as const };
		const [before, after] = [place, moved].map((one) =>
			blocksOf(level, one).map(middleOf)
		) as [Point[], Point[]];
		for (const [row, [x, y]] of before.entries()) {
			expect(after[row]?.[0]).toBeCloseTo(x + 500, 3);
			expect(after[row]?.[1]).toBeCloseTo(y, 3);
		}
	});
});

describe("roads, bridges and tunnels", () => {
	test("each step of a line gets one solid, and a closed way gets none", () => {
		const line: Point[] = [
			[0, 0],
			[100, 0],
			[200, 50],
		];
		const all = bars(line, [-10, 10], () => [0, 8], { side: "a" });
		expect(all).toHaveLength(2);
		const some = bars(line, [-10, 10], () => [0, 8], { side: "a" }, ([x]) => x < 90);
		expect(some).toHaveLength(1);
	});

	test("bridge decks are level with the banks", () => {
		const found = decks();
		expect(found.length).toBeGreaterThan(0);
		for (const deck of found) {
			expect(Math.max(...pointsOf(deck).map(([, , z]) => z))).toBe(4);
		}
	});

	test("no tunnel wall stands on a road", () => {
		const walls = tunnels().filter((solid) =>
			pointsOf(solid).some(([, , z]) => z < 0)
		);
		expect(walls.length).toBeGreaterThan(0);
		for (const wall of walls) {
			const at = middleOf(wall);
			for (const { line } of ROADS) {
				expect(fromLine(...at, line)).toBeGreaterThan(ROAD_WIDTH / 2 + 60);
			}
		}
	});
});

describe("what a wave needs", () => {
	const spawns = named("info_player_teamspawn");

	test("players have one open start, and every camp lets robots in", () => {
		const open = spawns.filter(({ keys }) => keys.StartDisabled === 0);
		const red = open.filter(({ keys }) => keys.TeamNum === 2);
		expect(new Set(red.map(({ keys }) => keys.targetname)).size).toBe(1);
		expect(red).toHaveLength(12);
		const camps = open.filter(({ keys }) => keys.TeamNum === 3);
		expect(new Set(camps.map(({ keys }) => keys.targetname)).size).toBe(
			CAMPS.length
		);
	});

	test("nobody appears inside a block", () => {
		const blocks = PLACES.flatMap((place) => [
			...blocksOf(level, place),
			...(lookOf(place)?.solids ?? []),
		]);
		for (const spawn of spawns) {
			const [x, y, z] = spotOf(spawn);
			expect(blocks.some((block) => holds(block, [x, y, z + 40]))).toBe(false);
		}
	});

	test("robots bring the bomb to the hatch of the plan", () => {
		expect(named("item_teamflag")).toHaveLength(1);
		const zone = named("func_capturezone")[0];
		expect(holds(zone?.solids?.[0] as Solid, [...HATCH, 40])).toBe(true);
		expect(zone?.outputs?.[0]?.[1]).toStartWith("bots_win,RoundWin");
		expect(named("game_round_win")[0]?.keys.targetname).toBe("bots_win");
	});

	test("the tank's path is one chain that ends at the hatch", () => {
		const tracks = named("path_track");
		const byName = new Map(tracks.map((one) => [one.keys.targetname, one]));
		let at = byName.get("tank_path_1");
		let count = 1;
		while (at?.keys.target) {
			at = byName.get(at.keys.target);
			count += 1;
		}
		expect(count).toBe(tracks.length);
		const [x, y] = spotOf(at as Entity);
		expect(Math.hypot(x - HATCH[0], y - HATCH[1])).toBeLessThan(2);
		expect(tankLine().length).toBeGreaterThan(2);
	});

	test("the mission only names what the map has", () => {
		const names = new Set(map.entities.map(({ keys }) => keys.targetname));
		const asked = [
			...missionText().matchAll(
				/^\s*(?:Where|Target|StartingPathTrackNode) "?([a-z0-9_]+)"?$/gm
			),
		].map(([, name]) => name as string);
		expect(asked.length).toBeGreaterThan(CAMPS.length);
		for (const name of asked) {
			expect(names.has(name)).toBe(true);
		}
		expect(mostAtOnce()).toBe(MOST_ROBOTS);
	});

	test("every bracket of the mission is closed", () => {
		const text = missionText();
		expect(text.split("{").length).toBe(text.split("}").length);
	});
});

test("the written map holds every solid, entity and tile once", () => {
	const text = toVmf(map);
	const count = (line: RegExp) => text.match(line)?.length ?? 0;
	const counts = countMap(map);
	expect(count(/^\tsolid$/gm)).toBe(counts.brushes);
	expect(count(/^entity$/gm)).toBe(map.entities.length);
	expect(count(/^\t\t\tdispinfo$/gm)).toBe(counts.displacements);
	expect(text).not.toContain("NaN");
	expect(text).not.toContain("undefined");
});
