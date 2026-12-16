// Where a merc's killstreak eye flames start, from the points TF2 keeps on
// his class model. TF2 marks a glow point for each eye (eyeglow_L and
// eyeglow_R), just out of the face, but on the Soldier and the Medic those
// points sit below the eyes, on the cheeks. Every class with eyes of his own
// also has a point at the middle of each eyeball (lefteye and righteye), and
// that one is right on all of them. So the flame takes its height and side
// from the eye and only how far out it starts from the glow point. The Pyro
// and the Engineer have no eyes to mark: theirs start at the glow point, on
// the lenses.

/** A point of the class model: the bone it rides and Source's 3x4 matrix on
 * that bone, row by row, so the place is the last of each row. */
export interface Attachment {
	bone: string;
	local: number[];
	name: string;
}

export type EyeSide = "left" | "right";

/** The head bone's own axes: x across the face, y down it, z out of it. */
export interface EyePlace {
	at: [x: number, y: number, z: number];
	bone: string;
}

const GLOW = { left: "eyeglow_L", right: "eyeglow_R" } as const;
const EYE = { left: "lefteye", right: "righteye" } as const;

/** Where that eye's flame starts, or null on a model without glow points. */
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
	const face = eye?.bone === glow.bone ? eye : glow;
	return {
		at: [face.local[3] ?? 0, face.local[7] ?? 0, glow.local[11] ?? 0],
		bone: glow.bone,
	};
}
