// How the loadout card's stage lights and shades its model: TF2's own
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
	// TF2's look, measured against the game's own loadout screenshots on the
	// TF2 wiki: a strong, almost neutral light from all round with a trace of
	// violet, a soft key from above, a little front fill for the face and the
	// gun, and rims from behind on both sides that cut the silhouette out of
	// the background. A faint room reflection keeps painted metal (guns,
	// buckles) from going black, as TF2's own cubemaps do. The game writes its
	// light straight to the screen, so nothing is tone mapped here: the
	// neutral curve takes blue out of the darks and turns red cloth orange.
	// The lights go in at once, the reflection when it loads, so a stage that
	// draws before then still shows a lit merc.
	renderer.toneMapping = THREE.LinearToneMapping;
	renderer.toneMappingExposure = 1;
	scene.add(new THREE.HemisphereLight(0xff_f3_f7, 0x8a_80_84, 3.4));
	addLight(THREE, scene, 0xff_f3_f7, 1.1, [-2.5, 3.5, 2]);
	addLight(THREE, scene, 0xff_f3_f7, 0.3, [0.6, 1.2, 5]);
	addLight(THREE, scene, 0xff_fa_fc, 2.6, [2.2, 3.2, -3.4]);
	addLight(THREE, scene, 0xee_f0_ff, 1.4, [-3, 2.5, -2.5]);
	await roomReflection(THREE, renderer, scene, 0.15);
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
