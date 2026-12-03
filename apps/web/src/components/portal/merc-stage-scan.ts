// A robot's scan on the card: TF2's combat stand only breathes, so the stage
// turns the torso as one block (arms and weapon ride along, the grip never
// opens) and the head looks a little further than the gun.

import type * as Three from "three";

/** The robot scan: [bone, share of the turn, is the head]. The three spine
 * bones split the torso's turn so the waist does not kink. */
const SCAN_BONES: [string, number, boolean][] = [
	["bip_spine_1", 0.3, false],
	["bip_spine_2", 0.3, false],
	["bip_spine_3", 0.4, false],
	["bip_head", 1, true],
];
/** How far the torso turns each way, and the head beyond it, in radians. */
const SCAN_TORSO = 0.27;
const SCAN_HEAD = 0.3;
/** One sweep out and back takes about eleven seconds. */
const SCAN_SPEED = 0.57;

/** Squares a sine off, so a sweep rests at each end. */
function dwell(wave: number): number {
	return Math.tanh(2.4 * wave) / Math.tanh(2.4);
}

interface ScanPart {
	axis: Three.Vector3;
	base: Three.Quaternion;
	bone: Three.Object3D;
	head: boolean;
	out: Three.Quaternion;
	share: number;
}

export interface RobotScan {
	/** Turns the scan bones on top of the pose the clip just wrote. */
	update: (elapsed: number) => void;
}

/** The scan bones of a posed robot, turned about the model's upright. Null
 * when the model has none of them. */
export function createRobotScan(
	THREE: typeof Three,
	model: Three.Object3D,
	phase: number
): RobotScan | null {
	const parts: ScanPart[] = [];
	const up = new THREE.Vector3(0, 1, 0);
	for (const [name, share, head] of SCAN_BONES) {
		const bone = model.getObjectByName(name);
		if (!bone?.parent) {
			continue;
		}
		const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion());
		parts.push({
			axis: up.clone().applyQuaternion(parent.invert()).normalize(),
			base: bone.quaternion.clone(),
			bone,
			head,
			out: bone.quaternion.clone(),
			share,
		});
	}
	if (parts.length === 0) {
		return null;
	}
	const turn = new THREE.Quaternion();
	return {
		update(elapsed) {
			// Dwell at each end, cross the middle briskly: a machine
			// checking its arc, not a pendulum.
			const now = elapsed * SCAN_SPEED + phase;
			const body = dwell(Math.sin(now)) * 0.86 + Math.sin(now * 2.7) * 0.14;
			const look = dwell(Math.sin(now + 0.7));
			for (const part of parts) {
				// The mixer only writes a bone whose key changed, so tell
				// its fresh pose from the one this loop left last frame.
				if (!part.bone.quaternion.equals(part.out)) {
					part.base.copy(part.bone.quaternion);
				}
				turn.setFromAxisAngle(
					part.axis,
					part.share * (part.head ? look * SCAN_HEAD : body * SCAN_TORSO)
				);
				part.out.copy(part.base).premultiply(turn);
				part.bone.quaternion.copy(part.out);
			}
		},
	};
}
