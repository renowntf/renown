// The camera of a merc shown as a profile picture: head and shoulders, with
// room for his hat. It keeps his head in the middle while he turns, leans or
// dances (merc-stage-scene.ts places it each frame).

import type * as Three from "three";

/** What the picture shows under and over the head bone, which is at the top
 * of his neck: parts of how high that bone is when he stands. The upper arms
 * of all nine mercs start 0.10 to 0.13 under it. */
const BELOW = 0.21;
const ABOVE_LEAST = 0.21;
const ABOVE_MOST = 0.4;
/** Air over his hat. */
const AIR = 0.03;
/** How fast the camera follows his head: most of the way in a third of a
 * second, so a dance still sways in the picture. */
const FOLLOW = 7;

/** What the picture shows of a merc whose head bone stands at `head` over his
 * feet, and whose hat ends at `top`: how high it is, and how far its middle
 * is over the bone. */
export function bustWindow(
	head: number,
	top: number
): { middle: number; tall: number } {
	const over = (top - head) / head + AIR;
	const above = Math.min(Math.max(over, ABOVE_LEAST), ABOVE_MOST);
	return { middle: ((above - BELOW) / 2) * head, tall: (above + BELOW) * head };
}

/** How far off a camera stands to see this much height. */
export function bustDistance(tall: number, fov: number): number {
	return tall / 2 / Math.tan((fov * Math.PI) / 360);
}

/** The part of the way to his head the camera goes in `delta` seconds. */
export function followPart(delta: number, still: boolean): number {
	return still ? 1 : 1 - Math.exp(-FOLLOW * delta);
}

export interface BustView {
	/** Looks at his head where it is now. */
	step: (delta: number) => void;
}

/** The camera on a dressed merc's head. `floor` is where his feet are, and
 * `top` the highest point of him, before he strikes his pose. */
export function createBustView(
	THREE: typeof Three,
	camera: Three.PerspectiveCamera,
	bone: Three.Object3D,
	{ floor, still, top }: { floor: number; still: boolean; top: number }
): BustView {
	const at = bone.getWorldPosition(new THREE.Vector3());
	const { middle, tall } = bustWindow(at.y - floor, top - floor);
	const distance = bustDistance(tall, camera.fov);
	const aim = new THREE.Vector3();
	let placed = false;
	return {
		step(delta) {
			bone.getWorldPosition(at);
			at.y += middle;
			aim.lerp(at, placed ? followPart(delta, still) : 1);
			placed = true;
			camera.position.set(aim.x, aim.y, aim.z + distance);
			camera.lookAt(aim);
		},
	};
}
