// Where a merc's killstreak eye flames start, from the points TF2 keeps on
// his class model. Every class with eyes of his own has a point at the
// middle of each eyeball (lefteye and righteye), and TF2 also marks a glow
// point for each eye (eyeglow_L and eyeglow_R). The glow points are made to
// clear what the stock model wears over the eyes: the Soldier's helmet brim,
// the Medic's glasses, the lenses of the Pyro's mask and the Engineer's
// goggles. On a bare eye they sit off it, below the eyes on the Soldier.
//
// So a flame starts just in front of its own eye, at most an inch out, when
// nothing covers that eye, and at TF2's glow point when something does (the
// stage tests that on the dressed merc, sheen-eyes.ts) or when the class has
// no eye there (the Pyro, the Engineer, the Demoman's patch).

/** A point of the class model: the bone it rides and Source's 3x4 matrix on
 * that bone, row by row, so the place is the last of each row. */
export interface Attachment {
	bone: string;
	local: number[];
	name: string;
}

export type EyeSide = "left" | "right";

export type Point = [x: number, y: number, z: number];

/** One eye's places, in its bone's own space and TF2's units (inches). */
export interface EyePlace {
	bone: string;
	/** The middle of the eyeball and the way it looks (a unit vector); null
	 * where the class has no eye of his own. */
	eye: { at: Point; look: Point } | null;
	/** TF2's glow point for this eye. */
	glow: Point;
}

/** The furthest a flame starts in front of a bare eye, in inches. */
export const EYE_OUT = 1;
/** How far apart the Heavy's eyes are, in inches: the size the flames are
 * made for, and the size used on a class without eyes. */
export const HEAVY_EYE_SPAN = 2.85;

const GLOW = { left: "eyeglow_L", right: "eyeglow_R" } as const;
const EYE = { left: "lefteye", right: "righteye" } as const;

const placeOf = (point: Attachment): Point => [
	point.local[3] ?? 0,
	point.local[7] ?? 0,
	point.local[11] ?? 0,
];

/** Source points an attachment along its first axis: the matrix's first
 * column. */
function lookOf(point: Attachment): Point {
	const x = point.local[0] ?? 0;
	const y = point.local[4] ?? 0;
	const z = point.local[8] ?? 0;
	const length = Math.hypot(x, y, z) || 1;
	return [x / length, y / length, z / length];
}

/** That eye's places, or null on a model without glow points. */
export function eyePlace(
	attachments: readonly Attachment[],
	side: EyeSide
): EyePlace | null {
	const named = (name: string) =>
		attachments.find((entry) => entry.name === name);
	const glow = named(GLOW[side]);
	if (!glow) {
		return null;
	}
	const eye = named(EYE[side]);
	return {
		bone: glow.bone,
		eye:
			eye?.bone === glow.bone ? { at: placeOf(eye), look: lookOf(eye) } : null,
		glow: placeOf(glow),
	};
}

/** Where the flame starts: at TF2's glow point on a covered eye or where
 * there is no eye, else in front of the eye, as far out as the glow point
 * but never more than an inch. */
export function flameStart(place: EyePlace, covered: boolean): Point {
	const { eye, glow } = place;
	if (!eye || covered) {
		return glow;
	}
	const [x, y, z] = eye.at;
	const [lx, ly, lz] = eye.look;
	const ahead = (glow[0] - x) * lx + (glow[1] - y) * ly + (glow[2] - z) * lz;
	const out = Math.min(Math.max(ahead, 0), EYE_OUT);
	return [x + lx * out, y + ly * out, z + lz * out];
}

/** How far apart his eyes are, in inches: the class's own eyes, twice the
 * one eye's offset when he has one (the Demoman), else the Heavy's. */
export function eyeSpan(left: EyePlace, right: EyePlace): number {
	if (left.eye && right.eye) {
		const [ax, ay, az] = left.eye.at;
		const [bx, by, bz] = right.eye.at;
		return Math.hypot(ax - bx, ay - by, az - bz);
	}
	const one = left.eye ?? right.eye;
	return one ? Math.abs(one.at[0]) * 2 : HEAVY_EYE_SPAN;
}
