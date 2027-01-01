// The guns the killstreak sheens are shown on (sheen-stage.ts): each weapon's
// model loaded once, laid along X and given the sheen. A gun joins the scene
// only once its shaders and textures are ready (lib/stage-warm-up.ts), so the
// page never waits for its first picture.

import type * as Three from "three";

import type { ModelFiles } from "@/lib/model-files";
import { type WarmRenderer, warmUp } from "@/lib/stage-warm-up";

import { freeMeshes, materialsOf } from "./merc-stage-kit";
import { addSheen, type SheenUniforms } from "./sheen-shader";

export interface SheenGuns {
	/** Frees every gun. One still on its way is dropped when it comes. */
	dispose: () => void;
	/** A weapon's gun, hidden in the scene; null when it cannot be had. Each is
	 * loaded once, however many tiles show it. */
	gun: (url: string) => Promise<Three.Group | null>;
}

/** Turns the loaded gun so it lies along X, one unit long, centred. */
function layGun(THREE: typeof Three, model: Three.Object3D): Three.Group {
	model.updateMatrixWorld(true);
	model.traverse((child) => {
		const skinned = child as Three.SkinnedMesh;
		if (skinned.isSkinnedMesh) {
			skinned.computeBoundingBox();
		}
	});
	const box = new THREE.Box3().setFromObject(model);
	const size = box.getSize(new THREE.Vector3());
	const centre = box.getCenter(new THREE.Vector3());
	// The converted c_models stand on end: the muzzle up +Y, the trigger
	// toward +Z. Lay the gun down, muzzle to the right and trigger below.
	const laid = new THREE.Group();
	model.position.sub(centre);
	laid.add(model);
	laid.setRotationFromMatrix(
		new THREE.Matrix4().makeBasis(
			new THREE.Vector3(0, 0, -1),
			new THREE.Vector3(1, 0, 0),
			new THREE.Vector3(0, -1, 0)
		)
	);
	laid.scale.setScalar(1 / Math.max(size.x, size.y, size.z));
	const gun = new THREE.Group();
	gun.add(laid);
	return gun;
}

/** Gives every mesh of the gun its gloss and the sheen. */
function shineGun(gun: Three.Group, uniforms: SheenUniforms) {
	gun.traverse((child) => {
		const mesh = child as Three.Mesh;
		if (!mesh.isMesh) {
			return;
		}
		mesh.frustumCulled = false;
		for (const material of materialsOf(mesh)) {
			const standard = material as Three.MeshStandardMaterial;
			if (standard.isMeshStandardMaterial) {
				// TF2 shades a gun with no real metal, but with a soft
				// phong highlight along its barrel and grips: a little
				// gloss, not the dead matt of the converted model.
				standard.metalness = Math.min(standard.metalness, 0.15);
				standard.roughness = Math.min(Math.max(standard.roughness, 0.5), 0.62);
				addSheen(standard, uniforms);
			}
		}
	});
}

export function sheenGuns({
	camera,
	files,
	renderer,
	scene,
	THREE,
	uniforms,
}: {
	camera: Three.Camera;
	files: ModelFiles;
	renderer: WarmRenderer;
	/** The scene the guns join, its light already in. */
	scene: Three.Scene;
	THREE: typeof Three;
	uniforms: SheenUniforms;
}): SheenGuns {
	const guns = new Map<string, Promise<Three.Group | null>>();
	const shown: Three.Group[] = [];
	let gone = false;

	async function load(url: string): Promise<Three.Group | null> {
		const gltf = await files.loadAsync(url);
		const gun = layGun(THREE, gltf.scene);
		gun.visible = false;
		shineGun(gun, uniforms);
		await warmUp({
			camera,
			renderer,
			roots: [gun],
			scene,
			stale: () => gone,
		});
		if (gone) {
			// Never in the scene, so dispose did not reach this one.
			freeMeshes(THREE, gun);
			return null;
		}
		scene.add(gun);
		shown.push(gun);
		return gun;
	}

	return {
		dispose() {
			gone = true;
			for (const gun of shown) {
				freeMeshes(THREE, gun);
			}
		},
		gun(url) {
			let found = guns.get(url);
			if (!found) {
				found = load(url).catch(() => null);
				guns.set(url, found);
			}
			return found;
		},
	};
}
