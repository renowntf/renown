// How far apart two mercs stand in a partner taunt whose halves have no files
// (lineup-stage-pairs.ts). Both play its opening move then, a raised hand or
// two open arms, and TF2 has no number for how far that reaches: it differs
// by class and by taunt. So it is read off the pose: how far in front of the
// merc his hands and his face are while he holds it.
//
// No React and no markup here.

import type * as Three from "three";

import type { Built } from "./lineup-stage-kit";

/** The bones that meet the partner first. */
const REACHING = ["bip_hand_L", "bip_hand_R", "bip_head"];
/** From the wrist to the palm, and from the neck to the face, in columns. */
const PAST_THE_BONE = 0.07;
/** No nearer than this, in columns, or two broad mercs stand in each other. */
const NEAREST = 0.5;
/** Room for two outstretched arms: the distance of a merc whose hands are not
 * known. */
export const OPENING_APART = 1;
/** Two who both lean in with a fist out: the farthest. */
export const FARTHEST_APART = 1.3;
/** Moments of the clip looked at. */
const MOMENTS = 16;

/** How far in front of himself a merc holds his hands or his face in a clip,
 * in columns at his plain size: the middle one of its moments. Not the farthest
 * one: the Soldier swings an arm out for a moment as he raises the other hand
 * for the High Five, and then holds it over his head. Null for a model without
 * those bones. He is left as he stood. */
function reachOf(
	THREE: typeof Three,
	built: Built,
	clip: Three.AnimationClip
): number | null {
	const bones = REACHING.map((name) => built.root.getObjectByName(name)).filter(
		(bone) => bone !== undefined
	);
	if (bones.length === 0) {
		return null;
	}
	const mixer = new THREE.AnimationMixer(built.root);
	mixer.clipAction(clip).play();
	const at = new THREE.Vector3();
	const reaches: number[] = [];
	for (let moment = 0; moment < MOMENTS; moment += 1) {
		mixer.setTime(((moment + 0.5) / MOMENTS) * clip.duration);
		built.holder.updateWorldMatrix(true, true);
		// In his own space he looks along +z.
		const ahead = bones.map((bone) => {
			at.setFromMatrixPosition(bone.matrixWorld);
			return built.holder.worldToLocal(at).z;
		});
		reaches.push(Math.max(...ahead));
	}
	mixer.stopAllAction();
	mixer.uncacheRoot(built.root);
	reaches.sort((one, two) => one - two);
	const reach = reaches[MOMENTS / 2] ?? 0;
	const { grow, scale, size } = built.place;
	return (reach * size) / (scale * grow) + PAST_THE_BONE;
}

/** How far apart two mercs stand so that their hands meet, in columns at a
 * merc's plain size. */
export function apartFor(
	THREE: typeof Three,
	mercs: readonly [Built, Built],
	clips: readonly [Three.AnimationClip, Three.AnimationClip]
): number {
	const one = reachOf(THREE, mercs[0], clips[0]);
	const two = reachOf(THREE, mercs[1], clips[1]);
	if (one === null || two === null) {
		return OPENING_APART;
	}
	return Math.min(FARTHEST_APART, Math.max(NEAREST, one + two));
}
