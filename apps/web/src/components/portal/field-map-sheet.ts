// The field map's survey sheet: where each site, town, line and the river
// sit, in map units (the sheet is 1000 wide and 700 tall, the same shape as
// the painting), and the paths drawn through them.

import type { CSSProperties } from "react";

/** The side of its dot a site's name label stands on: north, east or west.
 * South, under the dot, when none is given. */
export type LabelSide = "e" | "n" | "w";

export type Point = readonly [x: number, y: number, label?: LabelSide];

/** Where each site sits. The sheet follows TF2's own Map of Badlands (the
 * one taped up on the Engineer Update page): the Hale River down the west,
 * the Gravel Sea beside it, the Thunder Mountains ringing Badwater Basin,
 * the Badwater Pipeline running north-east to Teufort, and Mann's Land in
 * the south. 2Fort sits at Teufort and Viaduct up in the Thunder Mountains;
 * the Mann Co. sites spread over the desert. The robot stands over the
 * south-east corner, so no site is placed there. The label sides keep every
 * name clear of the other names, the dots, the title and the robot down to a
 * sheet 470px wide. */
export const SITES: Readonly<Record<string, Point>> = {
	cp_badlands: [444, 396],
	cp_foundry: [561, 460],
	ctf_2fort: [852, 192],
	koth_viaduct: [646, 105],
	mvm_bigrock: [171, 425, "n"],
	mvm_coaltown: [329, 216, "n"],
	mvm_decoy: [434, 544],
	mvm_ghost_town: [128, 322, "e"],
	mvm_mannhattan: [906, 300, "w"],
	mvm_mannworks: [679, 524],
	mvm_rottenburg: [92, 542, "e"],
	pl_upward: [721, 237],
};

/** Room for maps added later that have no drawn site yet. The first four
 * sit on the drawn lines. */
export const SPARE_SITES: readonly Point[] = [
	[793, 322],
	[392, 301, "n"],
	[298, 513, "n"],
	[580, 604],
	[255, 615],
	[480, 165, "n"],
	[612, 377],
	[230, 250],
];

/** The Well, a waypoint of the pipeline. */
const WELL: Point = [273, 381];

/** Lore towns from the Map of Badlands that are not playable sites. */
export const LANDMARKS: readonly { at: Point; name: string }[] = [
	{ at: WELL, name: "The Well" },
	{ at: [301, 321], name: "Gravelpit" },
];

/** The Badwater Pipeline, drawn as a pipe like on the original map: from
 * the west edge past The Well, south of the basin, up to Teufort. */
const PIPELINE: readonly (readonly (string | Point)[])[] = [
	[
		[-20, 436],
		WELL,
		"cp_badlands",
		[594, 333],
		"pl_upward",
		[782, 167],
		[1020, 110],
	],
	["pl_upward", "ctf_2fort"],
	["pl_upward", [793, 322], "mvm_mannhattan", [1020, 375]],
];

/** The rail lines that tie the other sites to the pipeline. */
const RAILS: readonly (readonly (string | Point)[])[] = [
	["mvm_ghost_town", "mvm_coaltown", [392, 301], "cp_badlands"],
	[WELL, "mvm_bigrock", "mvm_rottenburg", [-20, 600]],
	["mvm_bigrock", [298, 513], "mvm_decoy", [580, 604]],
	["cp_badlands", "cp_foundry", "mvm_mannworks"],
	["cp_badlands", "mvm_decoy"],
	["koth_viaduct", [679, 167], "pl_upward"],
];

/** Where a line crosses the river. */
export const BRIDGES: readonly Point[] = [[50, 424]];

/** The painted Hale River, traced so the water can be seen to move. */
const RIVER: readonly Point[] = [
	[434, 10],
	[426, 30],
	[379, 86],
	[345, 155],
	[282, 177],
	[207, 164],
	[164, 152],
	[126, 158],
	[79, 186],
	[67, 236],
	[95, 292],
	[57, 355],
	[54, 405],
	[73, 461],
	[45, 530],
	[20, 592],
	[5, 625],
];

/** Where the robots push in from the south-east. */
export const ADVANCES = [
	"M842,600 C772,642 672,640 604,612",
	"M800,440 C772,474 742,496 704,516",
] as const;

/** A spot on the sheet as CSS percentages for an HTML label over it. */
export function place([x, y]: Point): CSSProperties {
	return { "--x": `${x / 10}%`, "--y": `${y / 7}%` } as CSSProperties;
}

/** A smooth line through the points (a Catmull-Rom spline as Bezier curves). */
function smoothPath(points: readonly Point[]): string {
	const [first] = points;
	if (!first) {
		return "";
	}
	let d = `M${first[0]},${first[1]}`;
	for (let index = 0; index < points.length - 1; index += 1) {
		const before = points[index - 1] ?? points[index];
		const from = points[index];
		const to = points[index + 1];
		const after = points[index + 2] ?? to;
		if (!(before && from && to && after)) {
			continue;
		}
		const c1x = from[0] + (to[0] - before[0]) / 6;
		const c1y = from[1] + (to[1] - before[1]) / 6;
		const c2x = to[0] - (after[0] - from[0]) / 6;
		const c2y = to[1] - (after[1] - from[1]) / 6;
		d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${to[0]},${to[1]}`;
	}
	return d;
}

/** Twine from pin to pin: from the westmost pin, always on to the nearest
 * pin not yet tied, so the string does not cross the whole sheet. */
export function twinePath(pins: readonly Point[]): string {
	const left = pins.toSorted((a, b) => a[0] - b[0]);
	let at = left.shift();
	if (!at) {
		return "";
	}
	let d = `M${at[0]},${at[1]}`;
	while (left.length > 0) {
		const from: Point = at;
		left.sort(
			(a, b) =>
				Math.hypot(a[0] - from[0], a[1] - from[1]) -
				Math.hypot(b[0] - from[0], b[1] - from[1])
		);
		at = left.shift();
		if (!at) {
			break;
		}
		d += ` L${at[0]},${at[1]}`;
	}
	return d;
}

function linePath(line: readonly (string | Point)[]): string {
	return smoothPath(
		line.flatMap((stop): Point[] => {
			if (typeof stop !== "string") {
				return [stop];
			}
			const site = SITES[stop];
			return site ? [site] : [];
		})
	);
}

export const RAIL_PATHS = RAILS.map(linePath);
export const PIPE_PATHS = PIPELINE.map(linePath);
export const RIVER_PATH = smoothPath(RIVER);
