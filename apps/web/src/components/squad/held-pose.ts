// A pose held on a merc of any 3D stage: the squad lineup's
// (lineup-stage-poses.ts) and the loadout's (portal/merc-stage-pose.ts).
//
// The pose is a moment of one of TF2's own animations, laid over the stand
// pose by a mixer of its own, or a loop of it when the pose is animated
// (poses.ts). The weapon in his hands stays only where TF2 keeps it in that
// taunt, as when he plays it (taunt-weapons.ts). When the pose is let go the
// merc is as he stood before.
//
// No React and no markup here.

import type * as Three from "three";

import {
	heldMeshes,
	meshesOn,
	PROP_BONE,
	type TauntClip,
} from "./lineup-stage-taunts";
import { type PosePlay, poseTime } from "./poses";

export interface HeldPose {
	/** Shows the weapon again until the next step: a taunt that keeps it in
	 * hand is about to play over the pose. */
	showWeapon: () => void;
	/** Moves an animated pose on by this many seconds. */
	step: (delta: number) => void;
	/** Lets go: the merc stands as before. */
	stop: () => void;
}

/** Puts a merc in a pose. With reduced motion an animated pose is held still. */
export function holdPose(
	THREE: typeof Three,
	root: Three.Object3D,
	{ clip, keepsWeapon }: TauntClip,
	play: PosePlay,
	reducedMotion: boolean
): HeldPose {
	const shown = reducedMotion ? { ...play, animated: false } : play;
	const mixer = new THREE.AnimationMixer(root);
	const action = mixer.clipAction(clip).play();
	// The time is set by hand each step, so a pose can sway to and fro.
	action.paused = true;
	let elapsed = 0;
	const put = () => {
		action.time = poseTime(shown, clip.duration, elapsed);
		mixer.update(0);
	};
	put();
	const props = meshesOn(root, PROP_BONE);
	const weapon = keepsWeapon ? [] : heldMeshes(root);
	const away = [...new Set([...props, ...weapon])];
	const show = (list: readonly Three.Object3D[], visible: boolean) => {
		for (const mesh of list) {
			mesh.visible = visible;
		}
	};
	show(away, false);
	return {
		showWeapon: () => show(weapon, true),
		step(delta) {
			show(away, false);
			if (shown.animated) {
				elapsed += delta;
				put();
			}
		},
		stop() {
			mixer.stopAllAction();
			mixer.uncacheRoot(root);
			show(away, true);
		},
	};
}
