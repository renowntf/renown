// The soft studio room a 3D merc's painted metal reflects.

import type * as Three from "three";

import { warmShaders } from "./stage-warm-up";

/** The renderer, but what it is told to draw it only compiles the shaders
 * for, each for the very picture it would go into. */
function compileOnly(renderer: Three.WebGLRenderer): Three.WebGLRenderer {
	return Object.create(renderer, {
		render: {
			value: (scene: Three.Object3D, camera: Three.Camera) => {
				renderer.compile(scene, camera);
			},
		},
	});
}

/** The room as a reflection for the scene, `size` pixels to a side. three.js
 * draws it at 256 by itself, with 256 samples to a pixel: more work than the
 * merc, and the page waits for it on a slow phone. A quarter of that is an
 * eighth of the work, and a faint, blurred room looks the same.
 *
 * three.js also draws with its shaders the moment it has asked for them, and
 * the page stands still until the device has compiled them. So everything is
 * gone through once without drawing, and drawn when the shaders are ready. */
export async function roomReflection(
	THREE: typeof Three,
	renderer: Three.WebGLRenderer,
	size = 64
): Promise<Three.Texture> {
	const { RoomEnvironment } = await import(
		"three/examples/jsm/environments/RoomEnvironment.js"
	);
	const room = new RoomEnvironment();
	const reflect = (pmrem: Three.PMREMGenerator) =>
		pmrem.fromScene(room, 0.04, 0.1, 100, { size });

	const ahead = new THREE.PMREMGenerator(compileOnly(renderer));
	const undrawn = reflect(ahead);
	const lost = () => renderer.getContext().isContextLost();
	// Shaders that could not be readied are waited for below, as ever.
	await warmShaders(renderer, lost).catch(() => false);

	const pmrem = new THREE.PMREMGenerator(renderer);
	const { texture } = reflect(pmrem);
	pmrem.dispose();
	// Only now: three.js drops a shader with the last material that uses it.
	undrawn.dispose();
	ahead.dispose();
	room.dispose();
	return texture;
}
