// The soft studio room a 3D merc's painted metal reflects.

import type * as Three from "three";

/** The room as a reflection for the scene, `size` pixels to a side. three.js
 * draws it at 256 by itself, with 256 samples to a pixel: more work than the
 * merc, and the page waits for it on a slow phone. A quarter of that is an
 * eighth of the work, and a faint, blurred room looks the same. */
export async function roomReflection(
	THREE: typeof Three,
	renderer: Three.WebGLRenderer,
	size = 64
): Promise<Three.Texture> {
	const { RoomEnvironment } = await import(
		"three/examples/jsm/environments/RoomEnvironment.js"
	);
	const room = new RoomEnvironment();
	const pmrem = new THREE.PMREMGenerator(renderer);
	const { texture } = pmrem.fromScene(room, 0.04, 0.1, 100, { size });
	pmrem.dispose();
	room.dispose();
	return texture;
}
