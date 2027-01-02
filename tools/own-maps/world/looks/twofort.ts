// 2Fort: two forts of planks and metal that look at each other over the
// river, and the covered bridge between them. RED is in the north, as in
// Valve's own map. The bridge is TF2's own model of it.

import { box } from "../../solids";
import type { Part, Place } from "../places";
import { type Prop, prop } from "../props";
import {
	door,
	house,
	join,
	lamp,
	type Look,
	onWalls,
	panel,
	type Side,
	skinOf,
	type Style,
	WARM,
} from "./kit";

interface Team {
	/** Where the river is from this fort. */
	front: Side;
	/** Of the models that have one for each team. */
	skin: number;
	style: Style;
}

const RED: Team = {
	front: "south",
	skin: 0,
	style: {
		base: "concrete/concretewall001b",
		baseHigh: 96,
		door: "wood/grain_elevator_facade_14b",
		post: "wood/wood_beam02",
		roof: "metal/wall027",
		wall: "wood/wood_wall005b",
	},
};

const BLU: Team = {
	front: "north",
	skin: 1,
	style: {
		base: "concrete/concretewall011b",
		baseHigh: 96,
		door: "metal/metaldoor001",
		post: "metal/ibeam001b",
		roof: "metal/metaldoor001",
		wall: "metal/wall016",
	},
};

/** The road goes through under the gate, and everything else with it. */
const EAVES = { gate: 336, tower: 470, wing: 336 };

/** One side of a fort. `way` is 1 for the east one, -1 for the west one. */
function wing(part: Part, way: 1 | -1, team: Team): Look {
	const { front, skin, style } = team;
	const back = front === "south" ? "north" : "south";
	const [inner, outer]: [Side, Side] =
		way === 1 ? ["west", "east"] : ["east", "west"];
	return join(
		{ solids: house(part, { eaves: EAVES.wing, roof: "east" }, style) },
		// The tower hides the far end of the front.
		{ props: onWalls(part, front, "window", 236, [way * -250, way * -10]) },
		door(part, front, way * -130, "small", style.door, skin),
		// The hills behind the forts reach the far ends of their walls.
		{ props: onWalls(part, back, "window", 236, [way * -230]) },
		door(part, back, 0, "gate", style.door, skin),
		{ props: onWalls(part, outer, "windowSmall", 230, [0, front === "south" ? -180 : 180]) },
		{ props: onWalls(part, inner, "vent", 250, [-200, 200]) },
		lamp(part, inner, 0, 250, skin)
	);
}

function tower(part: Part, way: 1 | -1, team: Team): Look {
	const { front, style } = team;
	const outer: Side = way === 1 ? "east" : "west";
	return join(
		{ solids: house(part, { eaves: EAVES.tower, roof: "hip" }, style) },
		{
			props: [front, outer].flatMap((side) => [
				...onWalls(part, side, "window", 380, [0]),
				...onWalls(part, side, "windowSmall", 200, [0]),
			]),
			// The floor of the lookout, all the way around.
			solids: (["east", "north", "south", "west"] as const).map((side) => {
				const isAcross = side === "east" || side === "west";
				const half = part.size[isAcross ? 1 : 0] / 2;
				return panel(part, side, [-half, half], [288, 304], style.post, 0);
			}),
		}
	);
}

function fort(parts: readonly Part[], team: Team): Look {
	const [west, east, gate, westTower, eastTower] = parts as [
		Part,
		Part,
		Part,
		Part,
		Part,
	];
	return join(
		wing(west, -1, team),
		wing(east, 1, team),
		{ solids: house(gate, { eaves: EAVES.gate, roof: "east" }, team.style) },
		tower(westTower, -1, team),
		tower(eastTower, 1, team)
	);
}

/** What lies around one fort: y goes out from the river for both. */
function yard(way: 1 | -1, skin: number): Prop[] {
	const at = (x: number, y: number, z = 0) => [x, way * y, z] as const;
	return [
		prop("crate", at(-630, 690), 90),
		prop("crateSmall", at(-625, 690, 39), 20),
		prop("oilDrum", at(-308, 716), 30, skin === 0 ? 1 : 3),
		prop("oilDrum", at(-322, 672), 200, skin === 0 ? 2 : 4),
		prop("hay", at(630, 700, 9), 0),
		prop("hay", at(625, 702, 35), 15),
		prop("barrel", at(320, 708), 0),
		prop("pickup", at(-340, 1540), 90, skin),
		prop("woodPile", at(975, 1000, 14)),
		prop("spool", at(340, 1430, 24), 40),
		prop("crate", at(425, 1420), 5),
		prop("pole", at(-1040, 820), 90),
		prop("pole", at(1040, 820), 90),
		prop("rockLow", at(-1200, 860), way * 50),
		prop("rock", at(1230, 900), way * 130),
		prop("shrub", at(-1080, 640), 70),
		prop("shrubs", at(1090, 690), 200),
		prop("shrub", at(-470, 560), 10),
		prop("shrub", at(500, 548), 120),
	];
}

/** Under the model's own floor, as in Valve's map: 12 units lower than it. */
const DECK = -8;

const BRIDGE: Partial<Look> = {
	lights: [-240, 0, 240].map((y) => ({ at: [0, y, 190], colour: WARM })),
	props: [
		prop("bridgeCover", [0, 0, DECK]),
		prop("bridgeSides", [0, 0, DECK]),
		prop("bridgeSupports", [0, 0, DECK - 20], 90),
	],
	solids: [
		box(
			[-116, -448, DECK - 12, 116, 448, DECK + 12],
			skinOf("wood/wood_bridge002")
		),
	],
};

export const twofort = ({ parts }: Place): Look =>
	join(
		fort(parts.slice(0, 5), RED),
		fort(parts.slice(5, 10), BLU),
		BRIDGE,
		{ props: [...yard(1, RED.skin), ...yard(-1, BLU.skin)] }
	);
