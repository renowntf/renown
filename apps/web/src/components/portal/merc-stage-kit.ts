// The three.js pieces every merc stage shares: the kit (three.js, the glTF
// loader and SkeletonUtils, imported once per page by titan.tf's stage), the
// renderer setup, the idle clip and freeing a model's GPU memory. Used by
// merc-stage (one merc on a card), podium-stage (the top three) and the squad
// lineup.

import type * as Three from "three";

import { lowPerfOn } from "@/lib/low-perf/store";
import { loadStageKit, type StageKit } from "@/lib/tf-stage/kit";

const MODEL_URL = "/assets/renown/models";

/** The class's merc model, RED team, with its idle and proud clips. */
export function mercModelUrl(classId: string): string {
	return `${MODEL_URL}/${classId}.glb`;
}

/** three.js, the glTF loader and SkeletonUtils' clone, as titan.tf's stage
 * loads them. */
export type MercKit = StageKit;

/**
 * The kit, imported once for every stage on the page (this card, the squad
 * lineup, the podium). Nothing on the GPU, so it can be shared. Refused in
 * low performance mode, so a stage that missed the mode never downloads
 * three.js; every caller then keeps its still picture.
 */
export function loadMercKit(): Promise<MercKit> {
	if (lowPerfOn()) {
		return Promise.reject(new Error("Low performance mode is on"));
	}
	return loadStageKit();
}

/** The files of the kit, for fetchPart (shell/warm-later.ts): lib/tf-stage/
 * kit.ts asks for the same ones. */
export const kitFiles = () =>
	Promise.all([
		import("three"),
		import("three/examples/jsm/loaders/GLTFLoader.js"),
		import("three/examples/jsm/libs/meshopt_decoder.module.js"),
		import("three/examples/jsm/utils/SkeletonUtils.js"),
		import("three/examples/jsm/environments/RoomEnvironment.js"),
		import("three/examples/jsm/effects/OutlineEffect.js"),
		import("three/examples/jsm/controls/OrbitControls.js"),
	]);

/**
 * True where the flat drawing should stand in for 3D: low performance mode
 * (lib/low-perf), which a weak device turns on by itself (little memory, two
 * cores at most, data saver, less motion, slow frames) and the player can
 * turn on or off. The podium, the squad lineup, the lobby map and the sheens
 * ask it right before they would import three.js.
 */
export function lowPowerDevice(): boolean {
	return lowPerfOn();
}

/** A see-through, low-power renderer on the canvas, in TF2's neutral tone. */
export function createMercRenderer(
	THREE: typeof Three,
	canvas: HTMLCanvasElement,
	exposure: number
): Three.WebGLRenderer {
	const renderer = new THREE.WebGLRenderer({
		alpha: true,
		antialias: true,
		canvas,
		powerPreference: "low-power",
	});
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	renderer.toneMapping = THREE.NeutralToneMapping;
	renderer.toneMappingExposure = exposure;
	// three.js asks for the log of every shader, and the page waits for it.
	renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
	return renderer;
}

/** A merc model's idle clip, else its first one. */
export function idleClip(
	animations: readonly Three.AnimationClip[]
): Three.AnimationClip | undefined {
	return animations.find((entry) => entry.name === "idle") ?? animations[0];
}

/** A mesh's materials as a list, whether it has one or several. */
export function materialsOf(mesh: Three.Mesh): Three.Material[] {
	return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

/** Frees the geometry, materials and textures of every mesh under root. */
export function freeMeshes(THREE: typeof Three, root: Three.Object3D) {
	root.traverse((child) => {
		const mesh = child as Three.Mesh;
		if (!mesh.isMesh) {
			return;
		}
		mesh.geometry.dispose();
		for (const material of materialsOf(mesh)) {
			for (const value of Object.values(material)) {
				if (value instanceof THREE.Texture) {
					value.dispose();
				}
			}
			material.dispose();
		}
	});
}
