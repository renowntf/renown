// The little stage the Australium bar stands on: the camera, the lights, the
// slow turn and the shine that sweeps across the gold. Every bar on a page is
// a frame of this one stage (shared-renderer.ts), and the still picture the
// small icons use is a frame of it too (STILL_TIME), so they all match.

import type * as Three from "three";

import { BAR_SHAPE, barGeometry, stampSize } from "./bar-model";
import { goldMaterial, goldRoom } from "./gold-material";
import { drawStamp } from "./logo-stamp";

/** The picture's width over its height, for every bar icon. */
export const BAR_ASPECT = 192 / 135;

/** The motion. Designer's dials. */
export const BAR_MOTION = {
	spinMs: 1100,
	/** A click spins the bar: whole turns, so it lands where it was, over
	 * this many milliseconds, fast at first and settling. */
	spinTurns: 2,
	/** How often the shine sweeps across, in seconds, and the share of that
	 * time the sweep takes; the rest of the beat the gold sits still. */
	sweepSeconds: 5.5,
	sweepShare: 0.45,
	/** How far it turns each way, and how long one sway takes, in seconds. */
	swing: 0.3,
	swingSeconds: 7,
	/** The camera's height angle over the bar. */
	tilt: 0.72,
	/** The turn's resting angle, seen from the front-left like TF2's icon. */
	yaw: -0.42,
} as const;

/** The moment the still picture and reduced motion show. */
export const STILL_TIME = 0.9;

export interface BarStage {
	camera: Three.PerspectiveCamera;
	/** Sets the bar and the sweep for a moment, in seconds, with `spin` more
	 * radians of turn when the bar was clicked (shared-renderer.ts). */
	pose: (seconds: number, spin?: number) => void;
	scene: Three.Scene;
}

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

/** Frames the bar so its widest turn still fits the picture. */
function frame(THREE: typeof Three): Three.PerspectiveCamera {
	const camera = new THREE.PerspectiveCamera(24, BAR_ASPECT, 0.1, 50);
	// Wide enough for the length, and aimed a little under the bar's middle,
	// so the near corner stays in the picture at the far end of the sway.
	const reach = BAR_SHAPE.length * 0.55 + 0.06;
	const halfAcross = Math.atan(Math.tan((24 * Math.PI) / 360) * BAR_ASPECT);
	const distance = reach / Math.tan(halfAcross);
	camera.position.set(
		0,
		Math.sin(BAR_MOTION.tilt) * distance,
		Math.cos(BAR_MOTION.tilt) * distance
	);
	camera.lookAt(0, -BAR_SHAPE.height * 0.22, 0);
	return camera;
}

/** Builds the stage once, for the renderer that draws it. */
export async function createBarStage(
	THREE: typeof Three,
	renderer: Three.WebGLRenderer
): Promise<BarStage> {
	const scene = new THREE.Scene();
	scene.environment = await goldRoom(THREE, renderer);

	const [w, h] = stampSize(1024);
	const bar = new THREE.Mesh(
		barGeometry(THREE),
		goldMaterial(THREE, drawStamp(w, h))
	);
	bar.position.y = -BAR_SHAPE.height / 2;
	const turn = new THREE.Group();
	turn.add(bar);
	scene.add(turn);

	// A warm key from the upper left, a soft fill, and a low white rim behind
	// that edges the far side without flaring on the top face.
	scene.add(light(THREE, 0xff_f0_d6, 2.2, [-3, 5, 4]));
	scene.add(light(THREE, 0xff_e2_b0, 0.6, [4, 1.5, 3]));
	scene.add(light(THREE, 0xff_ff_ff, 0.8, [2, 0.6, -4]));

	const camera = frame(THREE);

	function pose(seconds: number, spin = 0) {
		const sway = Math.sin((seconds / BAR_MOTION.swingSeconds) * Math.PI * 2);
		turn.rotation.y = BAR_MOTION.yaw + sway * BAR_MOTION.swing + spin;
		// The sweep: the gold rests, then the reflected room makes one whole
		// turn, easing in and out, so the lamps' bright bands slide along the
		// metal. A whole turn ends where it began, so the next beat starts
		// without a jump.
		const beat = (seconds % BAR_MOTION.sweepSeconds) / BAR_MOTION.sweepSeconds;
		const rest = 1 - BAR_MOTION.sweepShare;
		const run = Math.max(0, (beat - rest) / BAR_MOTION.sweepShare);
		const eased = run * run * run * (run * (run * 6 - 15) + 10);
		scene.environmentRotation.y = eased * Math.PI * 2;
	}
	pose(STILL_TIME);

	return { camera, pose, scene };
}
