// Dustbowl: the mine town. The mine is a tall mill with the mouth of its
// tunnel in front, where the track ends under the loading bridge. The tunnel
// is a few steps deep and closed: no robot goes in.

import { box } from "../../solids";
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
	type Side,
	skinOf,
	type Style,
	SUNK,
} from "./kit";

const MILL: Style = {
	base: "brick/wall028",
	baseHigh: 128,
	door: "wood/wood_wall001",
	post: "wood/wood_beam03",
	roof: "metal/wall026",
	wall: "wood/wood_wall002",
};
const TOWN: Style = {
	...MILL,
	baseHigh: 40,
	door: "wood/wood_wall002",
	wall: "wood/wood_wall001",
};
const STORE: Style = {
	...TOWN,
	door: "metal/metaldoor001",
	wall: "wood/grain_elevator_facade_13",
};
const STONE: Style = { ...TOWN, baseHigh: 40, wall: "brick/wall029" };

/** The mouth of the tunnel, as wide and as high as the wooden frame in it. */
const MOUTH = { deep: 200, half: 122, high: 250, roof: 380, y: 620 };
/** In the dark of the tunnel. */
const RED_LIGHT = "255 96 48 120";

function mine(part: Part): Look {
	const [wide, long] = [part.size[0] / 2, part.size[1] / 2];
	const [x0, x1] = [part.at[0] - wide, part.at[0] + wide];
	const [y0, y1] = [part.at[1] - long, part.at[1] + long];
	const back = x0 + MOUTH.deep;
	const [south, north] = [MOUTH.y - MOUTH.half, MOUTH.y + MOUTH.half];
	const mill: Part = {
		...part,
		at: [(back + x1) / 2, part.at[1]],
		size: [x1 - back, part.size[1]],
	};
	const office: Part = {
		...part,
		at: [(x0 + back) / 2, (north + y1) / 2],
		heights: [0, MOUTH.roof],
		size: [MOUTH.deep, y1 - north],
	};
	const wall = skinOf(MILL.base, MILL.roof, MILL.post);
	return join(
		{ solids: house(mill, { eaves: 510, roof: "north" }, MILL) },
		{ solids: house(office, { eaves: 350, roof: "flat" }, MILL) },
		{
			lights: [{ at: [back - 60, MOUTH.y, 170], colour: RED_LIGHT }],
			props: [
				...[x0 + 14, back - 50].map((x) =>
					prop("mineFrame", [x, MOUTH.y, 124], 90)
				),
				...[back - 128, back - 384].map((x) =>
					prop("track", [x, MOUTH.y, 2], 90)
				),
				prop("mineCar", [x0 - 90, MOUTH.y, 6], 90),
			],
			solids: [
				box([x0, y0, -SUNK, back, south, MOUTH.roof], wall),
				box([x0, south, MOUTH.high, back, north, MOUTH.roof], wall),
			],
		},
		door(office, "west", 60, "small", MILL.door),
		{
			props: [
				...onWalls(office, "west", "window", 240, [-60, 80]),
				...onWalls(mill, "south", "window", 220, [-180, 180]),
				...onWalls(mill, "south", "window", 400, [-180, 0, 180]),
				...onWalls(mill, "north", "window", 400, [-180, 0, 180]),
				...onWalls(mill, "east", "window", 400, [-200, 0, 200]),
				...onWalls(mill, "west", "windowSmall", 436, [-200, 0, 200]),
				prop("chimney", [mill.at[0] + 120, mill.at[1] - 180, 560]),
			],
		},
		door(mill, "south", 0, "gate", MILL.door),
		lamp(mill, "south", 0, 250)
	);
}

/** Where ore goes from the mill to the road: a shed on four posts. */
function loadingBridge(part: Part): Look {
	const [foot] = part.heights;
	const [half, side] = [part.size[0] / 2, part.size[1] / 2];
	const wood = skinOf(MILL.post);
	const posts = [-half + 8, half - 36].flatMap((x) =>
		[-side + 2, side - 30].map((y) => {
			const [east, north] = [part.at[0] + x, part.at[1] + y];
			return box([east, north, -SUNK, east + 28, north + 28, foot], wood);
		})
	);
	return join(
		{ solids: [...house(part, { eaves: 340, roof: "east" }, MILL), ...posts] },
		lamp(part, "west", 0, 280)
	);
}

/** A house of the town: its door and its lamp look at the road. */
function townHouse(part: Part, front: Side, eaves: number, style: Style): Look {
	const isAcross = front === "east" || front === "west";
	const ends: readonly Side[] = isAcross ? ["north", "south"] : ["east", "west"];
	const roof = isAcross ? "north" : "east";
	return join(
		{ solids: house(part, { eaves, roof }, style) },
		door(part, front, 50, "small", style.door),
		lamp(part, front, -40, eaves - 64),
		{
			props: [
				...onWalls(part, front, "windowSmall", 130, [-120], LIT),
				...ends.flatMap((side) => onWalls(part, side, "window", 124, [0])),
				prop("chimney", [part.at[0] - 70, part.at[1] + 60, eaves + 20]),
			],
		}
	);
}

/** The store has a gate for the wagons and a high front. */
function store(part: Part, front: Side): Look {
	return join(
		{ solids: house(part, { eaves: 250, roof: "flat" }, STORE) },
		door(part, front, 0, "gate", STORE.door),
		lamp(part, front, 130, 185),
		{
			props: [
				...onWalls(part, "north", "window", 160, [-100, 100]),
				...onWalls(part, "south", "window", 160, [-100, 100]),
				...onWalls(part, "east", "vent", 190, [100]),
			],
		}
	);
}

const YARD: readonly Prop[] = [
	prop("waterTower", [330, 1186, 0], 0),
	prop("crate", [440, 820, 0], 0),
	prop("crate", [438, 820, 39], 15),
	prop("crateSmall", [440, 900, 0], 0),
	prop("oilDrum", [760, 410, 0], 0),
	prop("oilDrum", [722, 418, 0], 60, 1),
	prop("barrel", [1350, 420, 0], 0),
	prop("woodPile", [1195, 400, 14], 90),
	prop("pickup", [520, -700, 0], 70, 1),
	prop("hay", [-690, 560, 9], 0),
	prop("hay", [-690, 480, 9], 10),
	prop("hay", [-692, 522, 35], 0),
	prop("barrel", [-660, -500, 0], 0),
	prop("crate", [-490, -830, 0], 0),
	prop("spool", [-490, -1120, 24], 15),
	prop("crateSmall", [510, -1240, 0], 20),
	prop("oilDrum", [516, -1180, 0], 0, 2),
	prop("pole", [-560, 60, 0], 0),
	prop("pole", [420, -330, 0], 20),
	prop("pole", [-580, -700, 0], 10),
	prop("rock", [960, -520, 0], 30),
	prop("rockLow", [-620, 860, 0], 100),
	prop("rockLow", [1130, 190, 0], 250),
	prop("cactus", [-500, 300, 0], 0),
	prop("cactus", [760, -350, 0], 90),
	prop("cactus", [-420, -560, 0], 200),
	prop("shrub", [-470, 720, 0], 0),
	prop("shrubs", [620, 300, 0], 60),
	prop("shrub", [500, -480, 0], 120),
	prop("shrubs", [-520, -230, 0], 250),
	prop("shrub", [-400, -1250, 0], 30),
	prop("pebbles", [-560, 420, 4], 0),
	prop("pebbles", [800, -640, 4], 170),
];

export function dustbowl({ parts }: Place): Look {
	const [mill, bridge, hotel, bank, smith, shop] = parts as [
		Part,
		Part,
		Part,
		Part,
		Part,
		Part,
	];
	return join(
		mine(mill),
		loadingBridge(bridge),
		townHouse(hotel, "east", 220, TOWN),
		townHouse(bank, "east", 210, STONE),
		townHouse(smith, "east", 250, { ...MILL, baseHigh: 40 }),
		store(shop, "west"),
		{ props: [...YARD] }
	);
}
