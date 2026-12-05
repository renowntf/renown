// The lobby's live map at the exposure the game would pick for its view
// (map-scene.ts): TF2's auto exposure, metered once on a small frame of the
// map without its sky, inside the range the map sets.

import type * as Three from "three";

/** The game's auto exposure, in its own numbers: the brightest 2% of the
 * view should sit at 60% light (mat_tonemap_percent_bright_pixels and
 * _target), and the whole view should average at least 3%
 * (mat_tonemap_min_avglum). */
const BRIGHT_SHARE = 0.02;
const BRIGHT_TARGET = 0.6;
const LEAST_AVERAGE = 0.03;
/** The game's exposure range when a map sets none (mat_autoexposure_min
 * and _max). */
export const GAME_RANGE: [number, number] = [0.5, 2];

/** Source maps are made for the game's auto exposure, which brightens a
 * dark cave and calms a sunny yard, inside the range each map sets. This
 * meters the view once, small, without its sky and before the exposure,
 * and answers the exposure the game would settle on. */
export function meter(
	THREE: typeof Three,
	renderer: Three.WebGLRenderer,
	scene: Three.Scene,
	camera: Three.Camera,
	sky: Three.Object3D[],
	range: [number, number]
): number {
	const [low, high] = range;
	const even = Math.min(high, Math.max(low, 1));
	const width = 96;
	const height = 54;
	const target = new THREE.WebGLRenderTarget(width, height, {
		type: THREE.FloatType,
	});
	const { background } = scene;
	const alpha = renderer.getClearAlpha();
	try {
		// Only what the map lights is metered: the sky and the empty
		// background stay clear (alpha 0).
		scene.background = null;
		renderer.setClearAlpha(0);
		for (const piece of sky) {
			piece.visible = false;
		}
		renderer.setRenderTarget(target);
		renderer.clear();
		renderer.render(scene, camera);
		const pixels = new Float32Array(width * height * 4);
		renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
		const lights: number[] = [];
		let sum = 0;
		for (let i = 0; i < pixels.length; i += 4) {
			if ((pixels[i + 3] ?? 0) < 0.5) {
				continue;
			}
			const light =
				0.2126 * (pixels[i] ?? 0) +
				0.7152 * (pixels[i + 1] ?? 0) +
				0.0722 * (pixels[i + 2] ?? 0);
			lights.push(light);
			sum += light;
		}
		if (lights.length < width * height * 0.05) {
			return even;
		}
		lights.sort((a, b) => a - b);
		const bright =
			lights[Math.floor((lights.length - 1) * (1 - BRIGHT_SHARE))] ?? 0;
		const average = sum / lights.length;
		const wanted = Math.max(
			BRIGHT_TARGET / Math.max(bright, 0.0001),
			LEAST_AVERAGE / Math.max(average, 0.0001)
		);
		return Math.min(high, Math.max(low, wanted));
	} catch {
		return even;
	} finally {
		for (const piece of sky) {
			piece.visible = true;
		}
		scene.background = background;
		renderer.setClearAlpha(alpha);
		renderer.setRenderTarget(null);
		target.dispose();
	}
}
