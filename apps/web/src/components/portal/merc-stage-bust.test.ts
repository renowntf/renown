import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import {
	bustDistance,
	bustWindow,
	createBustView,
	followPart,
} from "./merc-stage-bust";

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
		const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200);
		const bone = new THREE.Object3D();
		bone.position.set(0, 10, 0);
		const view = createBustView(THREE, camera, bone, {
			floor: 0,
			still: false,
			top: 11,
		});
		view.step(0.016);
		expect(camera.position.x).toBe(0);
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
});
