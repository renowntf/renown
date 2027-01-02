// TF2's own models that stand in the world: crates, windows, bridges. They
// come with the game, so the map only names them and nobody downloads one.
// The boxes are the ones in the model files. Only models that Valve made for
// standing still are here: the compiler leaves any other one out.

import type { Box, Point, Vec } from "../solids";
import type { Entity } from "../vmf";

interface Model {
	/** What it fills before the turn, from its own middle. */
	box: Box;
	/** One stands in the way, the other can be walked through. */
	isSolid: boolean;
	path: string;
}

const solid = (path: string, ...box: Box): Model => ({
	box,
	isSolid: true,
	path,
});
const open = (path: string, ...box: Box): Model => ({
	box,
	isSolid: false,
	path,
});

/** Walls: a model that hangs on one has it at x = 0 and looks east. */
export const MODELS = {
	barrel: solid("props_badlands/barrel01", -28, -28, 0, 28, 28, 80),
	bridgeCover: solid(
		"props_2fort/bridge_cover001",
		-134,
		-471,
		-5,
		136,
		469,
		273
	),
	bridgeSides: solid(
		"props_2fort/bridge_cover_sides001",
		-123,
		-449,
		0,
		123,
		453,
		267
	),
	bridgeSupports: solid(
		"props_2fort/bridgesupports001",
		-450,
		-155,
		-337,
		450,
		155,
		92
	),
	cactus: solid("props_foliage/cactus01", -9, -38, -1, 14, 39, 166),
	chimney: solid("props_2fort/chimney005", -12, -17, 0, 12, 7, 89),
	crate: solid("props_2fort/miningcrate001", -21, -36, 0, 22, 37, 39),
	crateSmall: solid("props_2fort/miningcrate002", -25, -23, 0, 26, 23, 43),
	doorFrame: solid("props_farm/doorframe002a", -1, -57, -1, 9, 57, 129),
	gateFrame: solid("props_farm/doorframe002d", -5, -105, -1, 13, 105, 192),
	hay: solid("props_gameplay/haybale", -19, -34, -9, 20, 34, 17),
	lamp: open("props_farm/lamp002", 0, -11, -41, 42, 11, 41),
	mineCar: solid("props_vehicles/mining_car_metal", -24, -42, 0, 24, 42, 68),
	mineFrame: solid("props_mining/tunnel_truss03c", -118, -13, -124, 120, 13, 124),
	oilDrum: solid("props_2fort/oildrum", -16, -16, 0, 16, 16, 55),
	oreWagon: solid("props_vehicles/train_orecar", -300, -72, -2, 300, 72, 146),
	pebbles: open("props_mining/rock006b", -137, -126, -13, 160, 162, 17),
	pickup: solid("props_vehicles/pickup03", -129, -50, 0, 129, 51, 102),
	pole: solid("props_2fort/telephonepole001", -12, -72, 0, 15, 73, 512),
	rock: solid("props_mining/rock002", -98, -129, -1, 98, 129, 279),
	rockLow: solid("props_mining/rock004", -108, -123, -1, 108, 124, 221),
	shrub: open("props_foliage/shrub_03b", -43, -36, -2, 50, 40, 107),
	shrubs: open("props_foliage/shrub_03_cluster", -50, -88, -4, 56, 37, 54),
	spool: solid("props_farm/spool_wire", -32, -32, -24, 32, 32, 24),
	track: open("props_mining/track_straight_256", -28, -128, -2, 28, 128, 5),
	vent: solid("props_farm/vent001", 0, -32, -32, 10, 32, 32),
	waterTower: solid("props_mining/watertower", -96, -114, 0, 96, 96, 742),
	window: solid("props_2fort/window004", 0, -48, -64, 6, 48, 64),
	windowSmall: solid("props_2fort/window001", 0, -27, -51, 14, 27, 53),
	woodPile: solid("props_farm/wood_pile", -26, -87, -14, 26, 87, 14),
} as const satisfies Record<string, Model>;

export type ModelKey = keyof typeof MODELS;

export interface Prop {
	at: Vec;
	model: ModelKey;
	/** Some models have one for each team, or a few colours. */
	skin?: number;
	/** Degrees, counterclockwise. */
	yaw?: number;
}

export const prop = (
	model: ModelKey,
	at: Vec,
	yaw = 0,
	skin = 0
): Prop => ({ at, model, skin, yaw });

/** The corners of its box on the ground, counterclockwise. */
export function propRing({ at, model, yaw = 0 }: Prop): Point[] {
	const [x0, y0, , x1, y1] = MODELS[model].box;
	const turn = (yaw * Math.PI) / 180;
	const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
	return (
		[
			[x0, y0],
			[x1, y0],
			[x1, y1],
			[x0, y1],
		] as const
	).map(([x, y]) => [
		at[0] + x * cos - y * sin,
		at[1] + x * sin + y * cos,
	]);
}

/** Its lowest and its highest point. */
export const propHeights = ({ at, model }: Prop): [number, number] => {
	const { box } = MODELS[model];
	return [at[2] + box[2], at[2] + box[5]];
};

/** Small things fade away far off: a picture of the whole world has enough. */
const FADE = { from: 2600, size: 200, to: 3400 };

export function propEntity({ at, model, skin = 0, yaw = 0 }: Prop): Entity {
	const { box, isSolid, path } = MODELS[model];
	const isSmall =
		Math.max(box[3] - box[0], box[4] - box[1], box[5] - box[2]) < FADE.size;
	return {
		keys: {
			angles: `0 ${yaw} 0`,
			classname: "prop_static",
			disableshadows: 0,
			fademaxdist: isSmall ? FADE.to : 0,
			fademindist: isSmall ? FADE.from : -1,
			fadescale: 1,
			model: `models/${path}.mdl`,
			origin: at.map((value) => Math.round(value)).join(" "),
			skin,
			// 6 is the shape the model was given for it, 0 is none.
			solid: isSolid ? 6 : 0,
		},
	};
}
