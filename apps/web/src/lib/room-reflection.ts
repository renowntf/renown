// What a 3D scene's metal reflects: another small scene, such as the soft
// studio room round a merc.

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

/** Goes once through drawing a scene's reflection, without drawing it: the
 * same drawing right after it then finds its shaders ready. For a drawing that
 * is not this file's own, such as the vendored light of lib/tf-stage.
 *
 * Call dispose only after that drawing, and free `scene` after it too:
 * three.js drops a shader with the last material that uses it. `undrawn` is
 * the reflection as it is so far: empty. */
export async function readyReflection(
	THREE: typeof Three,
	renderer: Three.WebGLRenderer,
	scene: Three.Scene,
	blur: number,
	size = 256
): Promise<{ dispose: () => void; undrawn: Three.Texture }> {
	// three.js asks the device this with the first texture. Asked after the
	// drawing, the page would wait for all of it; three.js keeps the answer.
	renderer.capabilities.getMaxAnisotropy();
	const ahead = new THREE.PMREMGenerator(compileOnly(renderer));
	const target = ahead.fromScene(scene, blur, 0.1, 100, { size });
	const lost = () => renderer.getContext().isContextLost();
	// Shaders that could not be readied are waited for by the drawing, as ever.
	await warmShaders(renderer, lost).catch(() => false);
	return {
		dispose() {
			target.dispose();
			ahead.dispose();
		},
		undrawn: target.texture,
	};
}

/** What a scene shows from its middle, `blur` blurred, as the reflection for
 * another scene, `size` pixels to a side. The caller frees `scene` after it.
 *
 * three.js draws with its shaders the moment it has asked for them, and the
 * page stands still until the device has compiled them. So everything is
 * gone through once without drawing, and drawn when the shaders are ready.
 * When the canvas went away meanwhile, nothing is drawn. */
export async function sceneReflection(
	THREE: typeof Three,
	renderer: Three.WebGLRenderer,
	scene: Three.Scene,
	blur: number,
	size = 256
): Promise<Three.Texture> {
	const ready = await readyReflection(THREE, renderer, scene, blur, size);
	if (renderer.getContext().isContextLost()) {
		ready.dispose();
		return ready.undrawn;
	}
	const pmrem = new THREE.PMREMGenerator(renderer);
	const { texture } = pmrem.fromScene(scene, blur, 0.1, 100, { size });
	pmrem.dispose();
	ready.dispose();
	return texture;
}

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
	const texture = await sceneReflection(THREE, renderer, room, 0.04, size);
	room.dispose();
	return texture;
}
