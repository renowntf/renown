import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import { STAGE_YAW } from "@/lib/tf-stage/classes";

import {
	bustDistance,
	bustSide,
	bustWindow,
	createBustView,
	followPart,
} from "./merc-stage-bust";

/** A camera on a head that starts 10 over the floor, facing the front. */
function viewed(rest = STAGE_YAW) {
	const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200);
	const turntable = new THREE.Group();
	const head = new THREE.Object3D();
	head.position.set(0, 10, 0);
	turntable.add(head);
	const view = createBustView(
		THREE,
		camera,
		{ head, headFront: new THREE.Vector3(0, 0, 1) },
		{ floor: 0, rest, still: false, top: 11, turntable }
	);
	/** How far the camera is from straight before his face, in radians. */
	const offFace = () => {
		const face = new THREE.Vector3(0, 0, 1).applyQuaternion(
			head.getWorldQuaternion(new THREE.Quaternion())
		);
		const at = head.getWorldPosition(new THREE.Vector3());
		return camera.position.clone().sub(at).angleTo(face);
	};
	return { camera, head, offFace, turntable, view };
}

describe("the camera of a profile picture (#231)", () => {
	test("a bare head and a tall hat both fit, a huge one does not shrink him", () => {
		const bare = bustWindow(10, 11);
		const hat = bustWindow(10, 13.5);
		const huge = bustWindow(10, 30);
		expect(bare.tall).toBeLessThan(hat.tall);
		// The hat's top is under the top of the picture.
		expect(10 + hat.middle + hat.tall / 2).toBeGreaterThan(13.5);
		expect(huge.tall).toBeLessThan(7.5);
	});

	test("the picture starts at his shoulders, well over his feet", () => {
		const { middle, tall } = bustWindow(10, 11);
		const bottom = 10 + middle - tall / 2;
		expect(bottom).toBeGreaterThan(7);
		expect(bottom).toBeLessThan(8);
	});

	test("the distance shows exactly that height", () => {
		const distance = bustDistance(4, 24);
		expect(2 * distance * Math.tan((12 * Math.PI) / 180)).toBeCloseTo(4);
	});

	test("it follows at once when still, and softly when he moves", () => {
		expect(followPart(0.016, true)).toBe(1);
		expect(followPart(0.016, false)).toBeGreaterThan(0);
		expect(followPart(0.016, false)).toBeLessThan(0.2);
	});

	test("the head stays in the middle as he leans away", () => {
		const { camera, head: bone, view } = viewed();
		view.step(0.016);
		expect(camera.position.x).toBeCloseTo(0);
		bone.position.set(3, 8, 0);
		view.step(0.016);
		// On its way, not there yet.
		expect(camera.position.x).toBeGreaterThan(0);
		expect(camera.position.x).toBeLessThan(1);
		for (let frame = 0; frame < 120; frame++) {
			view.step(0.016);
		}
		expect(camera.position.x).toBeCloseTo(3);
	});

	test("a pose that turns and bends his head still shows his face", () => {
		const { head, offFace, turntable, view } = viewed();
		turntable.rotation.y = STAGE_YAW;
		head.rotation.set(0.5, 0.9, 0, "YXZ");
		view.step(0.016);
		// Three quarters from the front, as when he just stands there.
		expect(offFace()).toBeLessThan(-STAGE_YAW + 0.1);
	});

	test("every class shows his face from the same side", () => {
		const { offFace, turntable, view } = viewed(-0.95);
		turntable.rotation.y = -0.95;
		view.step(0.016);
		expect(offFace()).toBeLessThan(-STAGE_YAW + 0.1);
	});

	test("a drag turns him, and the camera does not go along", () => {
		const { camera, turntable, view } = viewed();
		view.step(0.016);
		const before = camera.position.clone();
		turntable.rotation.y = 2;
		view.step(0.016);
		expect(camera.position.distanceTo(before)).toBeCloseTo(0);
	});

	test("it never goes behind him, or right under or over him", () => {
		const last = { pitch: 0, yaw: 0.3 };
		const back = bustSide({ x: 0.5, y: 0, z: -0.8 }, STAGE_YAW, last);
		expect(back.yaw).toBeLessThan(Math.PI / 2);
		const down = bustSide({ x: 0, y: -1, z: 0 }, STAGE_YAW, last);
		expect(down.pitch).toBeGreaterThan(-0.7);
		// Straight down is no side: it stays where it was.
		expect(down.yaw).toBe(0.3);
	});
});
