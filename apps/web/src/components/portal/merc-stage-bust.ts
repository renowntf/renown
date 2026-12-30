// The camera of a merc shown as a profile picture: head and shoulders, with
// room for his hat. It keeps his head in the middle while he turns, leans or
// dances, and goes round to the side his face is on when a pose turns or
// bends his head (merc-stage-scene.ts places it each frame).

import type * as Three from "three";

import { STAGE_YAW } from "@/lib/tf-stage/classes";
import type { GazeRig } from "@/lib/tf-stage/head-turn";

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
/** How fast it goes round to his face: slower, so a nod or a shake of his
 * head does not swing the picture. */
const ROUND = 2;
/** The furthest it goes round him, and under and over his face, in radians. */
const MOST_ROUND = 1.2;
const MOST_UNDER = 0.6;
const MOST_OVER = 0.5;
/** A face that points straighter up or down than this is on no side. */
const LEAST_LEVEL = 0.35;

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
export function followPart(
	delta: number,
	still: boolean,
	speed = FOLLOW
): number {
	return still ? 1 : 1 - Math.exp(-speed * delta);
}

interface BustSide {
	pitch: number;
	yaw: number;
}

/** Where the camera stands to see his face three quarters from the front, as
 * the stages show a merc. `face` is where his face points while the turntable
 * is not turned, and `rest` how the turntable stands until somebody drags it.
 * `last` is the side it was on. */
export function bustSide(
	face: { x: number; y: number; z: number },
	rest: number,
	last: BustSide
): BustSide {
	const level = Math.hypot(face.x, face.z);
	const pitch = Math.atan2(face.y, level);
	const yaw = Math.atan2(face.x, face.z) + rest - STAGE_YAW;
	return {
		pitch: Math.min(Math.max(pitch, -MOST_UNDER), MOST_OVER),
		yaw:
			level < LEAST_LEVEL
				? last.yaw
				: Math.min(Math.max(yaw, -MOST_ROUND), MOST_ROUND),
	};
}

export interface BustView {
	/** Looks at his head where it is now. */
	step: (delta: number) => void;
}

/** The camera on a dressed merc's head. `floor` is where his feet are, and
 * `top` the highest point of him, before he strikes his pose. `turntable` is
 * what a drag turns him on, and `rest` how it stands before a drag. */
export function createBustView(
	THREE: typeof Three,
	camera: Three.PerspectiveCamera,
	{ head: bone, headFront }: Pick<GazeRig, "head" | "headFront">,
	{
		floor,
		rest,
		still,
		top,
		turntable,
	}: {
		floor: number;
		rest: number;
		still: boolean;
		top: number;
		turntable: Three.Object3D;
	}
): BustView {
	const at = bone.getWorldPosition(new THREE.Vector3());
	const { middle, tall } = bustWindow(at.y - floor, top - floor);
	const distance = bustDistance(tall, camera.fov);
	const aim = new THREE.Vector3();
	const face = new THREE.Vector3();
	const turned = new THREE.Quaternion();
	const away = new THREE.Vector3();
	const over = new THREE.Vector3();
	let side: BustSide = { pitch: 0, yaw: 0 };
	let placed = false;
	return {
		step(delta) {
			bone.getWorldPosition(at);
			aim.lerp(at, placed ? followPart(delta, still) : 1);
			// Without the drag: that one is there to see his other sides.
			face.copy(headFront).applyQuaternion(bone.getWorldQuaternion(turned));
			face.applyQuaternion(turntable.getWorldQuaternion(turned).invert());
			const to = bustSide(face, rest, side);
			const part = placed ? followPart(delta, still, ROUND) : 1;
			side = {
				pitch: side.pitch + (to.pitch - side.pitch) * part,
				yaw: side.yaw + (to.yaw - side.yaw) * part,
			};
			placed = true;
			away.setFromSphericalCoords(1, Math.PI / 2 - side.pitch, side.yaw);
			// The middle of the picture is over the bone as the camera sees it.
			over.setFromSphericalCoords(1, -side.pitch, side.yaw);
			camera.position
				.copy(aim)
				.addScaledVector(over, middle)
				.addScaledVector(away, distance);
			camera.lookAt(at.copy(aim).addScaledVector(over, middle));
		},
	};
}
