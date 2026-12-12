// The little stage the Spell Shard stands on, beside the bar's (bar-stage.ts):
// the crystal leaning over as in the shard art, a small chip at its foot, a
// cool studio with a green and a purple glow for the faces to show, a slow
// turn about the crystal's own length and the same shine sweep as the gold.
// It draws through the bars' one renderer (shared-renderer.ts) in the same
// picture size, so it uses the bar's frame and still moment.

import type * as Three from "three";

import { BAR_ASPECT, type BarStage, STILL_TIME } from "./bar-stage";
import { type StudioRoom, studioRoom } from "./gold-material";
import { shardGeometry, shardMaterial } from "./shard-model";

/** The motion. Designer's dials. */
export const SHARD_MOTION = {
	/** How far the crystal leans to the right, as in the art. */
	lean: 0.62,
	/** How often the shine sweeps across, in seconds, and the share of that
	 * time the sweep takes. */
	sweepSeconds: 4.5,
	sweepShare: 0.5,
	/** Tipped towards the camera a little, so the top point shows. */
	tip: 0.32,
	/** Its slow turn about its own length: radians a second. */
	turnSpeed: 0.55,
} as const;

/** The studio the crystal reflects: bright white strips for the glints,
 * a green and a purple card for the spells' glow. */
const ROOM: StudioRoom = {
	lamps: [
		{ at: [0, 7, -4], color: [0.95, 1, 0.98], power: 5, size: [5, 1.4] },
		{ at: [-4, 5, 4], color: [1, 1, 1], power: 7, size: [2, 1.2] },
		{ at: [7, 1.5, 1], color: [0.95, 1, 1], power: 12, size: [0.6, 9] },
		{ at: [-6.5, 0.5, -3], color: [0.75, 0.45, 1], power: 4, size: [1.6, 8] },
		{ at: [0, -4.5, 6], color: [0.2, 1, 0.5], power: 1.4, size: [12, 3] },
		{ at: [5, -3, -5], color: [0.7, 0.3, 1], power: 2, size: [5, 3] },
		// Small bright cards all round, so a face flashes as it turns to one.
		{ at: [6, 4, -3], color: [1, 1, 1], power: 10, size: [0.8, 0.8] },
		{ at: [-6, 3, 2], color: [1, 1, 1], power: 10, size: [0.8, 0.8] },
		{ at: [3, -1, 7], color: [1, 1, 1], power: 8, size: [0.7, 0.7] },
		{ at: [-3, 2, -7], color: [0.9, 1, 0.95], power: 8, size: [0.8, 0.8] },
	],
	walls: [
		[0.01, 0.025, 0.015],
		[0.02, 0.015, 0.03],
		[0.08, 0.09, 0.1],
	],
};

function light(
	THREE: typeof Three,
	color: number,
	intensity: number,
	[x, y, z]: readonly [number, number, number]
): Three.DirectionalLight {
	const lamp = new THREE.DirectionalLight(color, intensity);
	lamp.position.set(x, y, z);
	return lamp;
}

/** Builds the stage once, for the renderer that draws it. */
export async function createShardStage(
	THREE: typeof Three,
	renderer: Three.WebGLRenderer
): Promise<BarStage> {
	const scene = new THREE.Scene();
	scene.environment = await studioRoom(THREE, renderer, ROOM);

	const geometry = shardGeometry(THREE);
	const material = shardMaterial(THREE);

	// The crystal: leaned over, then turned about its own length.
	const crystal = new THREE.Mesh(geometry, material);
	const lean = new THREE.Group();
	lean.rotation.set(SHARD_MOTION.tip, 0, -SHARD_MOTION.lean);
	lean.position.set(-0.12, 0.02, 0);
	lean.add(crystal);
	scene.add(lean);

	// The chip at its foot, on the right, leaning the other way a little.
	const chip = new THREE.Mesh(geometry, material);
	chip.scale.setScalar(0.3);
	const chipLean = new THREE.Group();
	chipLean.rotation.set(0.2, 0, -0.25);
	chipLean.position.set(0.95, -0.62, 0.3);
	chipLean.add(chip);
	scene.add(chipLean);

	scene.add(light(THREE, 0xff_ff_ff, 3.2, [-3, 5, 4]));
	scene.add(light(THREE, 0xd8_ff_e6, 0.9, [4, 1.5, 3]));
	scene.add(light(THREE, 0xc8_9a_ff, 1.6, [2, 0.6, -4]));

	const camera = new THREE.PerspectiveCamera(24, BAR_ASPECT, 0.1, 50);
	camera.position.set(0, 0.4, 5.3);
	camera.lookAt(0, 0, 0);

	function pose(seconds: number, spin = 0) {
		crystal.rotation.y = seconds * SHARD_MOTION.turnSpeed + spin;
		chip.rotation.y = -seconds * SHARD_MOTION.turnSpeed * 1.4 - spin;
		const beat =
			(seconds % SHARD_MOTION.sweepSeconds) / SHARD_MOTION.sweepSeconds;
		const rest = 1 - SHARD_MOTION.sweepShare;
		const run = Math.max(0, (beat - rest) / SHARD_MOTION.sweepShare);
		const eased = run * run * run * (run * (run * 6 - 15) + 10);
		scene.environmentRotation.y = eased * Math.PI * 2;
	}
	pose(STILL_TIME);

	return { camera, pose, scene };
}
