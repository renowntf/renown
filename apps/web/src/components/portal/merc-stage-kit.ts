// The three.js pieces every merc stage shares: the kit (three.js and the glTF
// loader, imported once per page), the WebGL probe, the renderer setup, the
// idle clip and freeing a model's GPU memory. Used by merc-stage (one merc on
// a card), podium-stage (the top three) and the squad lineup.

import type * as Three from "three";

const MODEL_URL = "/assets/renown/models";

/** The class's merc model, RED team, with its idle and proud clips. */
export function mercModelUrl(classId: string): string {
	return `${MODEL_URL}/${classId}.glb`;
}

/** three.js and the glTF loader, as loadMercKit answers them. */
export interface MercKit {
	GLTFLoader: typeof import("three/examples/jsm/loaders/GLTFLoader.js").GLTFLoader;
	MeshoptDecoder: typeof import("three/examples/jsm/libs/meshopt_decoder.module.js").MeshoptDecoder;
	THREE: typeof Three;
}

let kit: Promise<MercKit> | null = null;

/**
 * three.js and the glTF loader, imported once for every stage on the page
 * (this card, the squad lineup). Nothing on the GPU, so it can be shared.
 */
export function loadMercKit() {
	kit ??= Promise.all([
		import("three"),
		import("three/examples/jsm/loaders/GLTFLoader.js"),
		import("three/examples/jsm/libs/meshopt_decoder.module.js"),
	]).then(([THREE, loader, meshopt]) => ({
		GLTFLoader: loader.GLTFLoader,
		MeshoptDecoder: meshopt.MeshoptDecoder,
		THREE,
	}));
	kit.catch(() => {
		kit = null;
	});
	return kit;
}

export function hasWebGL(): boolean {
	try {
		const probe = document.createElement("canvas");
		const context = probe.getContext("webgl2") ?? probe.getContext("webgl");
		// Hand the probe's context straight back: browsers cap live contexts.
		context?.getExtension("WEBGL_lose_context")?.loseContext();
		return Boolean(context);
	} catch {
		return false;
	}
}

/**
 * A device that should get the flat drawing instead of 3D: the player asked
 * to save data, or the device has little memory or two cores at most. The
 * podium and the squad lineup both ask it.
 */
export function lowPowerDevice(): boolean {
	const nav = navigator as Navigator & {
		connection?: { saveData?: boolean };
		deviceMemory?: number;
	};
	if (nav.connection?.saveData) {
		return true;
	}
	if (typeof nav.deviceMemory === "number" && nav.deviceMemory < 2) {
		return true;
	}
	return nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 2;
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
