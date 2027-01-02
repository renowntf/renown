// What the dressed places are built from: houses, and what hangs on their
// walls. A house fills a part of places.ts and never leaves it, so the plan,
// the roads and the robots' ways hold for it as they do for the grey block.
// Houses are closed: they are to look at and to take cover behind.
//
// All spots are measured from the centre of the place.

import {
	type Box,
	box,
	extrude,
	frustum,
	NODRAW,
	type Point,
	type Skin,
	type Solid,
	type Vec,
} from "../../solids";
import type { Part } from "../places";
import { type ModelKey, type Prop, prop } from "../props";

export interface Light {
	at: Vec;
	colour: string;
}

/** All that stands in a place instead of its grey blocks. */
export interface Look {
	lights: Light[];
	props: Prop[];
	solids: Solid[];
}

export const join = (...looks: readonly Partial<Look>[]): Look => ({
	lights: looks.flatMap(({ lights = [] }) => lights),
	props: looks.flatMap(({ props = [] }) => props),
	solids: looks.flatMap(({ solids = [] }) => solids),
});

/** The materials of a house. */
export interface Style {
	/** Its foot, and how high that goes. */
	base: string;
	baseHigh: number;
	door: string;
	/** Corner posts and the beam under the roof. */
	post: string;
	roof: string;
	wall: string;
}

export interface Shape {
	/** Where the walls end and the roof starts. The roof ends with the part. */
	eaves: number;
	/** "east" and "north" have a ridge that runs that way. */
	roof: "east" | "flat" | "hip" | "north";
}

/** Units of wall for one luxel, as on the grey blocks. */
const LIGHT = 32;
/** Feet go this far into the ground, so no gap shows on a slope. */
export const SUNK = 24;
/** The walls stand back this far from the edge of the part. */
const INSET = 12;
const POST = 28;
const BEAM = 20;
const PARAPET = 16;

export const skinOf = (side: string, top = side, bottom = side): Skin => ({
	bottom,
	lightmap: LIGHT,
	side,
	top,
});

const edgesOf = ({ at, size }: Part, inset = 0) => ({
	x0: at[0] - size[0] / 2 + inset,
	x1: at[0] + size[0] / 2 - inset,
	y0: at[1] - size[1] / 2 + inset,
	y1: at[1] + size[1] / 2 - inset,
});

/** A box over the whole part, `inset` units in from its edge. */
function floor(
	part: Part,
	inset: number,
	[low, high]: readonly [number, number],
	skin: Skin
): Solid {
	const { x0, x1, y0, y1 } = edgesOf(part, inset);
	return box([x0, y0, low, x1, y1, high], skin);
}

function roofOf(part: Part, { eaves, roof }: Shape, style: Style): Solid[] {
	const top = part.heights[1];
	const skin = skinOf(style.wall, style.roof, style.post);
	const { x0, x1, y0, y1 } = edgesOf(part);
	if (roof === "flat") {
		const wall = skinOf(style.wall, style.post);
		const [a, b] = [x0 + PARAPET, x1 - PARAPET];
		return [
			floor(part, PARAPET, [eaves, eaves + 8], skin),
			box([x0, y0, eaves, x1, y0 + PARAPET, top], wall),
			box([x0, y1 - PARAPET, eaves, x1, y1, top], wall),
			box([x0, y0 + PARAPET, eaves, a, y1 - PARAPET, top], wall),
			box([b, y0 + PARAPET, eaves, x1, y1 - PARAPET, top], wall),
		];
	}
	if (roof === "hip") {
		const ring: Point[] = [
			[x0, y0],
			[x1, y0],
			[x1, y1],
			[x0, y1],
		];
		const hip = skinOf(style.roof, style.roof, style.post);
		return [frustum(ring, part.at, [eaves, top], [1, 0.1], hip)];
	}
	const isEast = roof === "east";
	const [across, along] = isEast ? [part.size[1], part.size[0]] : part.size;
	const gable: Point[] = [
		[-across / 2, eaves],
		[across / 2, eaves],
		[0, top],
	];
	return [extrude(gable, part.at, isEast ? 90 : 0, along, skin)];
}

/** A closed house in the size of its part. One that hangs has no foot. */
export function house(part: Part, shape: Shape, style: Style): Solid[] {
	const [foot] = part.heights;
	const { eaves } = shape;
	const beam = skinOf(style.post);
	const wall = skinOf(style.wall, style.wall, foot > 0 ? style.post : NODRAW);
	const low = foot > 0 ? foot : style.baseHigh;
	const { x0, x1, y0, y1 } = edgesOf(part, INSET / 2);
	const corners: Point[] = [
		[x0, y0],
		[x1 - POST, y0],
		[x1 - POST, y1 - POST],
		[x0, y1 - POST],
	];
	return [
		...(foot > 0
			? []
			: [
					floor(
						part,
						0,
						[-SUNK, low],
						skinOf(style.base, style.base, NODRAW)
					),
				]),
		floor(part, INSET, [low, eaves - BEAM], wall),
		...corners.map(([x, y]) =>
			box([x, y, low, x + POST, y + POST, eaves - BEAM], beam)
		),
		floor(part, 0, [eaves - BEAM, eaves], beam),
		...roofOf(part, shape, style),
	];
}

export type Side = "east" | "north" | "south" | "west";

const SIDES: Record<Side, { out: Point; yaw: number }> = {
	east: { out: [1, 0], yaw: 0 },
	north: { out: [0, 1], yaw: 90 },
	south: { out: [0, -1], yaw: 270 },
	west: { out: [-1, 0], yaw: 180 },
};

/**
 * A spot on a wall: `along` from its middle, to the east or to the north, and
 * `proud` units out of the edge of the part.
 */
function onWall(part: Part, side: Side, along: number, proud: number): Point {
	const [east, north] = SIDES[side].out;
	const far = part.size[east === 0 ? 1 : 0] / 2 + proud;
	return [
		part.at[0] + east * far + (east === 0 ? along : 0),
		part.at[1] + north * far + (east === 0 ? 0 : along),
	];
}

/** Models on a wall, one for each `along`, all at one height. */
export const onWalls = (
	part: Part,
	side: Side,
	model: ModelKey,
	high: number,
	alongs: readonly number[],
	skin = 0
): Prop[] =>
	alongs.map((along) =>
		prop(
			model,
			[...onWall(part, side, along, -INSET), high],
			SIDES[side].yaw,
			skin
		)
	);

/** The skin of a small window with somebody at home. */
export const LIT = 1;

/** A flat piece in front of a wall, from the wall to `proud`. */
export function panel(
	part: Part,
	side: Side,
	[from, to]: readonly [number, number],
	[low, high]: readonly [number, number],
	material: string,
	proud = 2
): Solid {
	const a = onWall(part, side, from, -INSET - 4);
	const b = onWall(part, side, to, proud);
	const size: Box = [
		Math.min(a[0], b[0]),
		Math.min(a[1], b[1]),
		low,
		Math.max(a[0], b[0]),
		Math.max(a[1], b[1]),
		high,
	];
	return box(size, skinOf(material));
}

const DOORS = {
	gate: { frame: "gateFrame", half: 94, high: 182 },
	small: { frame: "doorFrame", half: 50, high: 122 },
} as const;

/** A closed door in its frame. The skin is the team's. */
export function door(
	part: Part,
	side: Side,
	along: number,
	kind: keyof typeof DOORS,
	material: string,
	skin = 0
): Partial<Look> {
	const { frame, half, high } = DOORS[kind];
	return {
		props: [
			prop(frame, [...onWall(part, side, along, 0), 0], SIDES[side].yaw, skin),
		],
		solids: [
			panel(part, side, [along - half, along + half], [0, high], material),
		],
	};
}

export const WARM = "255 206 140 220";

/** A lamp on a wall, and its light in front of it. */
export function lamp(
	part: Part,
	side: Side,
	along: number,
	high: number,
	skin = 0
): Partial<Look> {
	return {
		lights: [
			{ at: [...onWall(part, side, along, 40), high - 30], colour: WARM },
		],
		props: [
			prop(
				"lamp",
				[...onWall(part, side, along, -INSET), high],
				SIDES[side].yaw,
				skin
			),
		],
	};
}
