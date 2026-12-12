// How the loadout card's stage lights and shades its model: TF2's warm
// loadout light for a merc, a neutral studio light for a robot, and the
// material tweaks that make each read like the game.

import type * as Three from "three";

import { ITEM_MARK } from "@/lib/tf-stage/dress";

import { materialsOf } from "./merc-stage-kit";

/** A faint room reflection, so painted metal keeps a sheen. */
async function roomReflection(
	THREE: typeof Three,
	renderer: Three.WebGLRenderer,
	scene: Three.Scene,
	intensity: number
) {
	const { RoomEnvironment } = await import(
		"three/examples/jsm/environments/RoomEnvironment.js"
	);
	const pmrem = new THREE.PMREMGenerator(renderer);
	scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
	pmrem.dispose();
	scene.environmentIntensity = intensity;
}

function addLight(
	THREE: typeof Three,
	scene: Three.Scene,
	color: number,
	intensity: number,
	[x, y, z]: readonly [number, number, number]
) {
	const light = new THREE.DirectionalLight(color, intensity);
	light.position.set(x, y, z);
	scene.add(light);
}

export async function lightStage(
	THREE: typeof Three,
	renderer: Three.WebGLRenderer,
	scene: Three.Scene,
	robotLight: boolean
) {
	if (robotLight) {
		// Robots are painted steel: a neutral studio light so the BLU paint
		// and the grey plating read true, not the mercs' warm brown cast. A
		// soft room reflection gives the metal its sheen, a cool fill opens
		// the shadow side, and a white rim cuts the shape out.
		renderer.toneMappingExposure = 1.3;
		scene.add(new THREE.HemisphereLight(0xf2_f5_ff, 0x2e_33_3a, 1.4));
		addLight(THREE, scene, 0xff_f6_ea, 2.6, [-2.2, 3, 4]);
		addLight(THREE, scene, 0xc8_dc_ff, 1.1, [3, 1.2, 3]);
		addLight(THREE, scene, 0xff_ff_ff, 3, [2.5, 2.8, -3.2]);
		await roomReflection(THREE, renderer, scene, 0.55);
		return;
	}
	// TF2's look: a warm key, a soft front fill so the face and the gun
	// read, warm bounce from the floor, and rims on both sides that cut the
	// silhouette out of the background. A faint room reflection keeps
	// painted metal (guns, buckles) from going black, as TF2's own
	// cubemaps do. The lights go in at once, the reflection when it loads,
	// so a stage that draws before then still shows a lit merc.
	renderer.toneMappingExposure = 1.2;
	scene.add(new THREE.HemisphereLight(0xff_f4_e6, 0x6b_56_46, 1.9));
	addLight(THREE, scene, 0xff_e6_c4, 2.6, [-2, 3, 4]);
	addLight(THREE, scene, 0xff_f0_e0, 0.9, [0.6, 1.2, 5]);
	addLight(THREE, scene, 0xff_f6_e6, 3.4, [2.5, 2.5, -3]);
	addLight(THREE, scene, 0xdf_e8_ff, 1.6, [-3, 2, -2.5]);
	await roomReflection(THREE, renderer, scene, 0.45);
}

/** Shades every mesh of the model for the stage. */
export function shadeModel(
	THREE: typeof Three,
	model: Three.Object3D,
	silhouette: boolean,
	robotLight: boolean
) {
	model.traverse((child) => {
		const mesh = child as Three.Mesh;
		if (!mesh.isMesh) {
			return;
		}
		mesh.frustumCulled = false;
		// Not met yet: a flat shadow of the shape, nothing more.
		if (silhouette) {
			mesh.material = new THREE.MeshBasicMaterial({ color: 0x1c_1a_19 });
			return;
		}
		for (const material of materialsOf(mesh)) {
			const standard = material as Three.MeshStandardMaterial;
			if (!standard.isMeshStandardMaterial) {
				continue;
			}
			// A robot's plating takes a little metal; an item it wears (the
			// B.M.O.C.) is cloth, shaded like a merc's.
			if (robotLight && !mesh.userData[ITEM_MARK]) {
				// Plating, not cloth: a little metal and a tighter shine.
				standard.metalness = 0.25;
				standard.roughness = 0.55;
			} else {
				// TF2 shades cloth, skin and guns alike, with no real metal:
				// a converted item marked fully metallic would only mirror
				// the room and read black.
				standard.metalness = Math.min(standard.metalness, 0.15);
				standard.roughness = Math.max(standard.roughness, 0.55);
			}
		}
	});
}
