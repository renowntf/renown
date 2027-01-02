// The places of the world in grey blocks: our own simple shapes, no map's
// geometry. All sizes in units, each part measured from its place's centre.

import type { Point } from "../solids";

export type PlaceKey =
	| "2fort"
	| "badlands"
	| "badwater"
	| "dustbowl"
	| "goldrush"
	| "granary"
	| "gravelpit"
	| "harvest"
	| "hightower"
	| "sawmill"
	| "thunder"
	| "upward"
	| "viaduct"
	| "well";

export interface Part {
	at: Point;
	/** Its foot and its top over the ground. */
	heights: readonly [number, number];
	/** "ramp" rises from nothing to its top, towards its own east. */
	kind: "block" | "ramp" | "round";
	/** East to west and south to north, before the turn. */
	size: Point;
	/** Degrees, counterclockwise. */
	turn: number;
}

export interface Place {
	at: Point;
	/** What everybody knows it by. */
	heart: string;
	key: PlaceKey;
	/** Where the plan writes the name, from the centre. */
	label: Point;
	name: string;
	parts: Part[];
	/** Kept free of hills. */
	radius: number;
}

const block = (
	x: number,
	y: number,
	width: number,
	depth: number,
	high: number,
	foot = 0,
	turn = 0
): Part => ({
	at: [x, y],
	heights: [foot, high],
	kind: "block",
	size: [width, depth],
	turn,
});

const round = (
	x: number,
	y: number,
	across: number,
	high: number,
	foot = 0
): Part => ({
	at: [x, y],
	heights: [foot, high],
	kind: "round",
	size: [across, across],
	turn: 0,
});

const ramp = (
	x: number,
	y: number,
	length: number,
	width: number,
	high: number,
	turn: number
): Part => ({
	at: [x, y],
	heights: [0, high],
	kind: "ramp",
	size: [length, width],
	turn,
});

/** One fort of 2Fort: two wings, a gate to walk through, two towers. */
const fort = (side: 1 | -1): Part[] => [
	block(-600, side * 1060, 660, 620, 420),
	block(600, side * 1060, 660, 620, 420),
	block(0, side * 1060, 540, 620, 420, 300),
	block(-800, side * 640, 260, 220, 560),
	block(800, side * 640, 260, 220, 560),
];

export const PLACES: readonly Place[] = [
	{
		at: [-5800, 5200],
		heart: "the bridge and both forts",
		key: "2fort",
		label: [-2950, 800],
		name: "2Fort",
		parts: [
			...fort(1),
			...fort(-1),
			block(0, 0, 400, 860, 0, -24),
			block(0, 0, 460, 760, 300, 270),
		],
		radius: 1500,
	},
	{
		at: [0, 0],
		heart: "the spire",
		key: "badlands",
		label: [0, 2250],
		name: "Badlands",
		parts: [
			round(0, 740, 560, 220),
			round(0, 740, 420, 720, 220),
			round(0, 740, 280, 1150, 720),
			block(0, 1180, 760, 320, 380),
			block(-1420, 180, 360, 520, 360),
			block(1420, 180, 360, 520, 360),
			block(-450, -1350, 420, 300, 300),
			block(560, -1420, 360, 300, 260),
		],
		radius: 1750,
	},
	{
		at: [1000, -12_000],
		heart: "the yard",
		key: "badwater",
		label: [-2000, -1500],
		name: "Badwater",
		parts: [
			block(-700, 1380, 760, 440, 420),
			block(-1050, -700, 520, 420, 340),
			block(1000, -850, 560, 420, 380),
			block(430, 920, 260, 420, 300),
			block(-620, -430, 320, 130, 128, 0, 15),
			block(620, -330, 320, 130, 128, 0, -20),
			block(0, -1500, 1000, 340, 340),
		],
		radius: 1700,
	},
	{
		at: [5200, -6200],
		heart: "the mine town",
		key: "dustbowl",
		label: [2750, 1400],
		name: "Dustbowl",
		parts: [
			block(900, 760, 820, 620, 620),
			block(330, 620, 320, 300, 380, 260),
			block(-980, 380, 420, 480, 300),
			block(-900, -360, 380, 420, 260),
			block(-760, -1000, 460, 380, 340),
			block(760, -1060, 420, 420, 300),
			round(330, 1180, 220, 640),
		],
		radius: 1450,
	},
	{
		at: [5500, 4800],
		heart: "the tower",
		key: "gravelpit",
		label: [-2100, 1750],
		name: "Gravel Pit",
		parts: [
			block(-420, 820, 620, 620, 120),
			block(-420, 820, 380, 380, 760, 120),
			block(-420, 820, 540, 540, 840, 760),
			block(1180, 740, 620, 460, 340),
			block(-1050, 260, 360, 420, 280),
			round(-820, -700, 300, 320),
			round(-1160, -560, 300, 320),
		],
		radius: 1450,
	},
	{
		at: [-5600, -5800],
		heart: "the rail yard",
		key: "well",
		label: [2750, 250],
		name: "Well",
		parts: [
			block(-430, 1090, 500, 480, 420),
			block(1130, 480, 520, 420, 420),
			block(520, -780, 700, 200, 180, 0, -37),
			block(-1180, -640, 400, 320, 300),
			round(680, -130, 260, 620),
			block(1180, -480, 420, 320, 300),
		],
		radius: 1500,
	},
	{
		at: [-11_500, -500],
		heart: "the silos",
		key: "granary",
		label: [-2350, 1050],
		name: "Granary",
		parts: [
			round(420, 620, 340, 820),
			round(800, 620, 340, 820),
			round(1180, 620, 340, 820),
			round(420, 1000, 340, 820),
			round(800, 1000, 340, 820),
			round(1180, 1000, 340, 820),
			block(-1000, -160, 620, 980, 460),
			block(-350, -1000, 700, 420, 340),
		],
		radius: 1500,
	},
	{
		at: [11_800, -1500],
		heart: "the cliff",
		key: "upward",
		label: [1950, 1700],
		name: "Upward",
		parts: [
			block(900, 120, 900, 1500, 420),
			ramp(340, -60, 1100, 280, 420, 90),
			block(340, 680, 280, 380, 420),
			block(1050, -260, 420, 420, 760, 420),
			block(-760, 800, 460, 420, 320),
			block(-700, -900, 520, 380, 300),
		],
		radius: 1500,
	},
	{
		at: [11_200, -8800],
		heart: "the mine",
		key: "goldrush",
		label: [1250, -1850],
		name: "Gold Rush",
		parts: [
			block(1050, 560, 680, 900, 640),
			block(540, 280, 360, 360, 400, 280),
			block(-1000, 760, 420, 420, 320),
			block(-960, -900, 460, 380, 300),
			block(1180, -820, 480, 420, 380),
			round(-520, 1280, 240, 460),
		],
		radius: 1450,
	},
	{
		at: [12_000, 6500],
		heart: "the saws in the rain",
		key: "sawmill",
		label: [1750, 1850],
		name: "Sawmill",
		parts: [
			block(700, 760, 900, 620, 440),
			block(900, -500, 560, 760, 400),
			block(-820, 1060, 600, 300, 220),
			block(-900, -640, 480, 420, 320),
			block(-720, 560, 420, 110, 160),
			block(-720, 740, 420, 110, 160),
		],
		radius: 1450,
	},
	{
		at: [-3500, 12_200],
		heart: "the snowy top",
		key: "viaduct",
		label: [1350, 1450],
		name: "Viaduct",
		parts: [
			block(0, 700, 2300, 260, 420, 360),
			block(-850, 700, 200, 260, 360),
			block(0, 700, 200, 260, 360),
			block(850, 700, 200, 260, 360),
			round(-760, 300, 440, 120),
			block(820, 220, 420, 360, 340),
			block(480, -1000, 480, 360, 320),
		],
		radius: 1400,
	},
	{
		at: [-11_800, 6500],
		heart: "the farm",
		key: "harvest",
		label: [-1950, 1850],
		name: "Harvest",
		parts: [
			block(-760, 480, 620, 520, 460),
			block(520, 1080, 540, 420, 420),
			block(820, -620, 520, 420, 360),
			round(-1100, -60, 260, 560),
			block(-820, -760, 420, 300, 240),
		],
		radius: 1450,
	},
	{
		at: [-10_800, -11_300],
		heart: "the two towers",
		key: "hightower",
		label: [-900, -2000],
		name: "Hightower",
		parts: [
			block(-560, 620, 420, 420, 1200),
			block(-560, 620, 620, 620, 200),
			block(460, -960, 420, 420, 1200),
			block(460, -960, 620, 620, 200),
			block(-1080, -420, 360, 700, 340),
			block(1120, 720, 340, 420, 300),
		],
		radius: 1450,
	},
	{
		at: [5500, 12_000],
		heart: "the dam",
		key: "thunder",
		label: [4250, -900],
		name: "Thunder Mountain",
		parts: [
			block(-100, -760, 2100, 260, 620),
			block(-900, -760, 300, 420, 760),
			block(700, -760, 300, 420, 760),
			block(-760, 720, 560, 460, 360),
			block(200, 1060, 620, 420, 400),
		],
		radius: 1450,
	},
];

export function placeAt(key: PlaceKey): Point {
	const place = PLACES.find((one) => one.key === key);
	if (!place) {
		throw new Error(`no place ${key}`);
	}
	return place.at;
}

/** The corners of a part in the world, counterclockwise. */
export function partRing(place: Place, part: Part): Point[] {
	const turn = (part.turn * Math.PI) / 180;
	const [w, d] = [part.size[0] / 2, part.size[1] / 2];
	const ring: Point[] =
		part.kind === "round"
			? Array.from({ length: 12 }, (_, corner): Point => {
					const way = ((corner + 0.5) / 12) * 2 * Math.PI;
					return [Math.cos(way) * w, Math.sin(way) * w];
				})
			: [
					[-w, -d],
					[w, -d],
					[w, d],
					[-w, d],
				];
	return ring.map(([x, y]) => [
		place.at[0] + part.at[0] + x * Math.cos(turn) - y * Math.sin(turn),
		place.at[1] + part.at[1] + x * Math.sin(turn) + y * Math.cos(turn),
	]);
}
