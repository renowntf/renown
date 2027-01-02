// Badlands: the spire, a rock with a wooden walk around its foot, and the
// sheds around it. Our own shapes in the rock and rust of Valve's map.

import {
	box,
	dice,
	frustum,
	hull,
	type Point,
	type Solid,
} from "../../solids";
import { closed } from "../../terrain";
import { bars } from "../blocks";
import type { Part, Place } from "../places";
import { type Prop, prop } from "../props";
import {
	door,
	house,
	join,
	lamp,
	LIT,
	type Look,
	onWalls,
	type Shape,
	skinOf,
	type Style,
	SUNK,
} from "./kit";

const RED_ROCK = skinOf("nature/rockwall012");
const PALE_ROCK = skinOf("nature/rockwall013");

const ring = ([x, y]: Point, far: number, corners: number): Point[] =>
	Array.from({ length: corners }, (_, corner): Point => {
		const way = ((corner + 0.5) / corners) * 2 * Math.PI;
		return [x + Math.cos(way) * far, y + Math.sin(way) * far];
	});

/** A piece of rock with uneven sides, inside a ring around the centre. */
function crag(
	centre: Point,
	far: number,
	heights: readonly [number, number],
	scales: readonly [number, number],
	seed: number
): Solid {
	const next = dice(seed);
	const sides = ring(centre, 1, 11).map(([x, y]): Point => {
		const own = far * (0.84 + next() * 0.16);
		return [
			centre[0] + (x - centre[0]) * own,
			centre[1] + (y - centre[1]) * own,
		];
	});
	const skin = heights[0] < 480 ? RED_ROCK : PALE_ROCK;
	return frustum(hull(sides), centre, heights, scales, skin);
}

const WALK = 212;

/** The spire stands on three parts, each narrower than the one under it. */
function spire([foot, body, tip]: readonly [Part, Part, Part]): Look {
	const { at } = foot;
	const [low, middle, high] = [foot, body, tip].map(
		({ size }) => size[0] / 2
	) as [number, number, number];
	const [step, shoulder, top] = [foot, body, tip].map(
		({ heights }) => heights[1]
	) as [number, number, number];
	const edge = ring(at, low - 6, 12);
	const posts = ring(at, low - 14, 12);
	const wood = skinOf("wood/wood_beam03");
	return join(
		{
			solids: [
				crag(at, low, [-SUNK, WALK], [1, 0.86], 11),
				crag(at, middle, [step, 480], [1, 0.84], 23),
				crag(at, middle, [480, shoulder], [0.92, 0.74], 37),
				crag(at, high, [shoulder, 950], [1, 0.8], 41),
				crag(at, high, [950, top], [0.84, 0.3], 53),
			],
		},
		// The walk: planks on posts, and a rail.
		{
			props: [
				prop("shrubs", [at[0] + 190, at[1] - 150, step + 4], 40),
				prop("shrub", [at[0] - 210, at[1] - 110, step + 2], 200),
			],
			solids: [
				frustum(
					edge,
					at,
					[WALK, step + 4],
					[1, 1],
					skinOf("wood/wood_bridge001")
				),
				...posts.flatMap(([east, north]) => [
					box([east - 7, north - 7, -SUNK, east + 7, north + 7, WALK], wood),
					box(
						[east - 4, north - 4, step + 4, east + 4, north + 4, step + 44],
						wood
					),
				]),
				...bars(
					closed(posts),
					[-3, 3],
					() => [step + 36, step + 44],
					wood
				),
			],
		}
	);
}

const WOOD: Style = {
	base: "concrete/concretewall011",
	baseHigh: 72,
	door: "wood/wood_wall001",
	post: "wood/wood_beam03",
	roof: "metal/wall026",
	wall: "wood/wood_wall002",
};
const METAL: Style = {
	...WOOD,
	door: "metal/metaldoor001",
	wall: "metal/wall011g",
};

/** A shed beside the junction, its gate towards the spire. */
function shed(part: Part, inner: "east" | "west"): Look {
	const outer = inner === "east" ? "west" : "east";
	return join(
		{ solids: house(part, { eaves: 276, roof: "north" }, METAL) },
		door(part, inner, 60, "gate", METAL.door),
		lamp(part, inner, 60, 240),
		{
			props: [
				...onWalls(part, inner, "windowSmall", 180, [-140]),
				...onWalls(part, outer, "window", 180, [-130, 130]),
				...onWalls(part, "north", "vent", 220, [0]),
				...onWalls(part, "south", "windowSmall", 180, [-80, 80]),
			],
		}
	);
}

function hut(part: Part, shape: Shape, style: Style): Look {
	return join(
		{ solids: house(part, shape, style) },
		door(part, "north", 60, "small", style.door),
		lamp(part, "north", -50, shape.eaves - 62),
		{
			props: [
				...onWalls(part, "north", "windowSmall", 130, [-110], LIT),
				...onWalls(part, "east", "windowSmall", 130, [0]),
				...onWalls(part, "west", "windowSmall", 130, [0]),
				prop("chimney", [part.at[0] + 90, part.at[1] - 60, shape.eaves + 8]),
			],
		}
	);
}

/** The lodge right behind the spire: only its ends and its back are seen. */
function lodge(part: Part): Look {
	return join(
		{ solids: house(part, { eaves: 290, roof: "east" }, WOOD) },
		door(part, "east", 0, "gate", WOOD.door),
		door(part, "west", 0, "gate", WOOD.door),
		lamp(part, "east", 0, 240),
		lamp(part, "west", 0, 240),
		{
			props: [
				...onWalls(part, "south", "window", 190, [-310, 310]),
				...onWalls(part, "north", "window", 190, [-240, 0, 240]),
			],
		}
	);
}

const YARD: readonly Prop[] = [
	prop("oreWagon", [1900, 628, 14], 0),
	prop("crate", [-1190, 400, 0], 85),
	prop("crateSmall", [-1195, 400, 39], 10),
	prop("crate", [-1200, 450, 0], 95),
	prop("oilDrum", [-1200, 10, 0], 0, 1),
	prop("oilDrum", [-1206, -36, 0], 90, 3),
	prop("barrel", [1206, -20, 0], 0),
	prop("spool", [1190, 420, 24], 30),
	prop("hay", [-610, -1170, 9], 80),
	prop("woodPile", [-700, -1330, 14], 0),
	prop("oilDrum", [426, -1240, 0], 0, 2),
	prop("crate", [690, -1235, 0], 85),
	prop("pole", [-1000, 260, 0], 0),
	prop("pole", [480, 970, 0], 60),
	prop("pole", [-700, -1090, 0], 60),
	prop("rockLow", [-520, 1010, 0], 40),
	prop("rock", [980, 70, 0], 110),
	prop("rockLow", [-1020, 40, 0], 200),
	prop("cactus", [-880, 330, 0], 0),
	prop("cactus", [830, 250, 0], 120),
	prop("cactus", [-250, -620, 0], 40),
	prop("cactus", [420, -1020, 0], 200),
	prop("shrub", [-360, 560, 0], 0),
	prop("shrubs", [350, 640, 0], 90),
	prop("shrub", [-820, 30, 0], 220),
	prop("shrubs", [-330, -780, 0], 10),
	prop("shrub", [360, -820, 0], 150),
	prop("shrubs", [900, 200, 0], 300),
	prop("pebbles", [-470, 740, 4], 0),
	prop("pebbles", [-300, -950, 4], 130),
	prop("pebbles", [480, -900, 4], 260),
];

export function badlands({ parts }: Place): Look {
	const [foot, body, tip, back, west, east, south, south2] = parts as [
		Part,
		Part,
		Part,
		Part,
		Part,
		Part,
		Part,
		Part,
	];
	return join(
		spire([foot, body, tip]),
		lodge(back),
		shed(west, "east"),
		shed(east, "west"),
		hut(south, { eaves: 264, roof: "flat" }, WOOD),
		hut(south2, { eaves: 216, roof: "east" }, METAL),
		{ props: [...YARD] }
	);
}
