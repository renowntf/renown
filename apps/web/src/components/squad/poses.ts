// The poses of the Catalog as the 3D stages play them: which of TF2's own
// animations a pose is, the moment of it a still pose holds, and the part an
// animated pose goes over.
//
// The moments were picked class by class on 30 Dec 2026 by measuring every
// file: the frame where the arms reach furthest and the feet are steady. The
// weapon taunt and the laugh end where they began, so they go round; a
// partner taunt ends waiting for the other merc, and the Soldier's weapon
// taunt ends away from its start, so those sway to and fro over their best
// part instead of jumping.
//
// No three.js, React or markup here, so it can be tested on its own.

import { poseOf } from "@renown/game-data";

export interface PosePlay {
	/** It moves: the merc owns the animated upgrade. */
	animated: boolean;
	/** A clip the class model carries itself. */
	clip?: string;
	/** Its animation file, "{class}" standing for the merc's class. */
	file?: string;
	/** The part an animated pose moves over, as shares of the clip. */
	from: number;
	/** The moment a still pose holds, as a share of the clip. */
	still: number;
	/** To and fro over the part, instead of round and round. */
	sway: boolean;
	to: number;
}

interface PoseClip {
	/** The part it moves over; the whole clip, round and round, without one. */
	part?: readonly [from: number, to: number];
	/** Classes that move over a part though the others go round. */
	partOf?: Readonly<Record<string, readonly [from: number, to: number]>>;
	still: number;
	/** The classes whose best moment is another one. */
	stillOf?: Readonly<Record<string, number>>;
	/** The file's name under /assets/renown/taunts/<class>/. */
	taunt: string;
}

const CLIPS: Readonly<Record<string, PoseClip>> = {
	"pose-flippin-awesome": {
		part: [0.4, 1],
		still: 0.6,
		taunt: "flippin-awesome",
	},
	"pose-high-five": { part: [0.4, 0.85], still: 0.5, taunt: "high-five" },
	"pose-rock-paper-scissors": {
		part: [0.4, 1],
		still: 0.6,
		taunt: "rock-paper-scissors",
	},
	"pose-schadenfreude": {
		still: 0.5,
		stillOf: {
			demoman: 0.65,
			engineer: 0.55,
			heavy: 0.15,
			pyro: 0.45,
			scout: 0.65,
			soldier: 0.25,
			spy: 0.45,
		},
		taunt: "laugh",
	},
	"pose-square-dance": { part: [0.4, 1], still: 0.45, taunt: "square-dance" },
	"pose-victory": {
		partOf: { soldier: [0.7, 1] },
		still: 0.5,
		stillOf: {
			heavy: 0.6,
			pyro: 0.78,
			scout: 0.4,
			sniper: 0.7,
			soldier: 0.8,
			spy: 0.65,
		},
		taunt: "weapon",
	},
};

const LOADOUT_IDLE = "pose-loadout-idle";

/**
 * What a merc of this class plays for the pose in a public look. Null for
 * the loadout stance, which is how every merc stands anyway, and for an id
 * this page does not know.
 */
export function posePlay(
	shownId: string | undefined,
	classId: string
): PosePlay | null {
	if (!shownId) {
		return null;
	}
	const { animated, poseId } = poseOf(shownId);
	if (poseId === LOADOUT_IDLE) {
		return animated
			? { animated, clip: "idle", from: 0, still: 0, sway: false, to: 1 }
			: null;
	}
	const clip = CLIPS[poseId];
	if (!clip) {
		return null;
	}
	const part = clip.partOf?.[classId] ?? clip.part;
	return {
		animated,
		file: `/assets/renown/taunts/{class}/${clip.taunt}.glb`,
		from: part?.[0] ?? 0,
		still: clip.stillOf?.[classId] ?? clip.still,
		sway: part !== undefined,
		to: part?.[1] ?? 1,
	};
}

/** The address of a pose's animation file for a class, when it has one. */
export function poseFile(
	shownId: string | undefined,
	classId: string
): string | undefined {
	return posePlay(shownId, classId)?.file?.replace("{class}", classId);
}

/**
 * Where in its clip a pose is, in seconds, this long after it was struck. It
 * starts at the still moment, or for a sway at the start of its part, and
 * slows down at both ends of a sway.
 */
export function poseTime(
	play: PosePlay,
	duration: number,
	elapsed: number
): number {
	if (!(duration > 0)) {
		return 0;
	}
	if (!play.animated) {
		return play.still * duration;
	}
	const start = play.from * duration;
	const length = (play.to - play.from) * duration;
	if (play.sway) {
		// The middle of the way goes by at the clip's own speed.
		const turn = (2 * elapsed) / length;
		return start + (length * (1 - Math.cos(turn))) / 2;
	}
	return start + ((play.still * duration - start + elapsed) % length);
}
