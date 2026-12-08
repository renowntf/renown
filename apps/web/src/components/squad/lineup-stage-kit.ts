// The parts of the squad lineup's stage (lineup-stage.ts) that do not need
// the stage itself: the room's light, the blob shadow, and building one merc
// in their class model, dressed in their loadout and standing in TF2's
// stand pose for the weapon in their hands.

import type { TfClassId, TfClassLoadout } from "@renown/game-data";
import type * as Three from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { showBodygroups } from "../portal/merc-bodygroups";
import {
	applyStance,
	noteRestPose,
	putOn,
	stanceFor,
	tfCatalog,
	tfStances,
} from "../portal/merc-dress";
import { dressFor } from "../portal/merc-outfit";
import { materialsOf } from "../portal/merc-stage-kit";

/** Breathing for a merc in a stand pose: [bone, how far it rocks]. TF2's
 * stand poses are still frames, so the chest rises and the head settles. */
const BREATH_BONES: [string, number][] = [
	["bip_spine_2", 0.012],
	["bip_spine_3", 0.018],
	["bip_head", -0.02],
];

export interface StageFigure {
	classId: TfClassId;
	/** The place's index in the whole lineup. */
	column: number;
	forward: boolean;
	/** The class loadout the merc wears; empty wears stock. */
	loadout: TfClassLoadout;
	/** Sideways from its place in the rank, in the rank's columns. */
	nudge: number;
	/** For a merc that could not be dressed: the clip it plays instead. */
	pose: "idle" | "proud";
	/** The rank it stands in, 0 being the front one. */
	row: number;
	/** How many stand in that rank. */
	rowSize: number;
	/** How much taller than its class it stands: 1, or more for the merc
	 * the home lobby is about. */
	scale: number;
	/** Its place in that row, from the left. */
	spot: number;
}

/** One merc model, built, dressed and posed, ready to be placed. */
export interface Built {
	breath: { amount: number; base: Three.Quaternion; bone: Three.Object3D }[];
	/** The merc's class: a taunt's file is per class. */
	classId: string;
	/** The class model's own clips ("idle", "proud"), for a taunt to play. */
	clips: readonly Three.AnimationClip[];
	/** The taunt playing on it now; its stand pose and breathing wait. */
	taunt: {
		action: Three.AnimationAction;
		/** The clock's time it was last moved on, and when it ends. */
		at: number;
		ends: number;
		/** What it put away (the weapon), to show again when it ends. */
		hidden: Three.Object3D[];
		mixer: Three.AnimationMixer;
	} | null;
	/** The model itself, under the holder. */
	root: Three.Object3D;
	/** The head bone, which a name tag over the head follows; null when the
	 * model has none. */
	head: Three.Object3D | null;
	/** From the head bone up to the top of the bare head, in model units. */
	headLift: number;
	/** How far a hat stands over the bare head, in model units. */
	crown: number;
	/** The body's height in model units, hats and weapons left out. */
	height: number;
	holder: Three.Group;
	key: string;
	mixer: Three.AnimationMixer | null;
	phase: number;
	/** Where it stands now: set by the stage each time it is placed. */
	place: {
		row: number;
		/** The rank's size on screen, the front rank being 1. */
		scale: number;
		shadow: Three.Mesh | null;
		x: number;
		z: number;
	};
	release: () => void;
}

export function figureKey(figure: StageFigure): string {
	return `${figure.classId}|${figure.pose}|${JSON.stringify(figure.loadout)}`;
}

/** A soft dark blob for under each merc's feet. */
export function shadowTexture(THREE: typeof Three): Three.Texture {
	const size = 128;
	const paint = document.createElement("canvas");
	paint.width = size;
	paint.height = size;
	const context = paint.getContext("2d");
	if (context) {
		const middle = size / 2;
		const gradient = context.createRadialGradient(
			middle,
			middle,
			0,
			middle,
			middle,
			middle
		);
		gradient.addColorStop(0, "rgba(10, 6, 4, 0.75)");
		gradient.addColorStop(0.5, "rgba(10, 6, 4, 0.4)");
		gradient.addColorStop(1, "rgba(10, 6, 4, 0)");
		context.fillStyle = gradient;
		context.fillRect(0, 0, size, size);
	}
	const texture = new THREE.CanvasTexture(paint);
	texture.colorSpace = THREE.SRGBColorSpace;
	return texture;
}

export function disposeMaterial(THREE: typeof Three, material: Three.Material) {
	for (const value of Object.values(material)) {
		if (value instanceof THREE.Texture) {
			value.dispose();
		}
	}
	material.dispose();
}

/** Frees a loaded model's meshes: their geometry, materials and textures. */
export function releaseModel(THREE: typeof Three, root: Three.Object3D) {
	root.traverse((child) => {
		const mesh = child as Three.Mesh;
		if (!mesh.isMesh) {
			return;
		}
		mesh.geometry.dispose();
		for (const material of materialsOf(mesh)) {
			disposeMaterial(THREE, material);
		}
	});
}

/**
 * The Loadout light (merc-stage), so a merc looks the same in the party room
 * as on their own stand: a warm key, a soft front fill so faces and guns read
 * in a row seen from the front, warm bounce from the floor, and rims on both
 * sides that cut each merc out of the red wall. A faint room reflection keeps
 * painted metal from going black, as TF2's cubemaps do. Answers the
 * reflection's texture, for dispose.
 */
export async function lightRoom(
	THREE: typeof Three,
	renderer: Three.WebGLRenderer,
	scene: Three.Scene
): Promise<Three.Texture> {
	const { RoomEnvironment } = await import(
		"three/examples/jsm/environments/RoomEnvironment.js"
	);
	const pmrem = new THREE.PMREMGenerator(renderer);
	const room = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
	pmrem.dispose();
	scene.environment = room;
	scene.environmentIntensity = 0.4;
	// A notch under the Loadout stand: seen small and front-on, RED cloth
	// would wash out to pink at the stand's exposure.
	renderer.toneMappingExposure = 1.02;
	scene.add(new THREE.HemisphereLight(0xff_f4_e6, 0x6b_56_46, 1.6));
	const lights: [number, number, [number, number, number]][] = [
		[0xff_e6_c4, 2.6, [-2, 3, 4]], // key
		[0xff_f0_e0, 0.9, [0.6, 1.2, 5]], // front fill
		[0xff_f6_e6, 3.4, [2.5, 2.5, -3]], // warm rim
		[0xdf_e8_ff, 1.6, [-3, 2, -2.5]], // cool rim
	];
	for (const [color, strength, [x, y, z]] of lights) {
		const light = new THREE.DirectionalLight(color, strength);
		light.position.set(x, y, z);
		scene.add(light);
	}
	return room;
}

/** Bounds of the body as posed now: skinned meshes cache theirs, so each is
 * recomputed from the bones. Items (hats, weapons) are left out, so a tall
 * hat does not shrink the merc wearing it. */
function bodyBox(THREE: typeof Three, root: Three.Object3D): Three.Box3 {
	root.updateMatrixWorld(true);
	const box = new THREE.Box3();
	// Body groups an item hides (shoes under boots, hair under a hat) still
	// count, so the merc stands at his own height whatever he wears.
	root.traverse((child) => {
		const mesh = child as Three.SkinnedMesh;
		if (!mesh.isMesh || mesh.userData.rnItem) {
			return;
		}
		if (mesh.isSkinnedMesh) {
			mesh.computeBoundingBox();
			if (mesh.boundingBox) {
				box.union(mesh.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
			}
		} else {
			box.expandByObject(mesh);
		}
	});
	if (box.isEmpty()) {
		box.setFromObject(root);
	}
	return box;
}

/** The bone a hat hangs on, and a name tag follows. */
const HEAD_BONE = "bip_head";
/** The tallest hat a name tag steps over, as a share of the body's height:
 * a taller one (a tower of hats) stands in front of the tag instead of
 * lifting it out of the room. */
const CROWN_MOST = 0.16;

/** The top of what the merc wears on the head, as posed now: every item
 * that hangs on the head bone. Weapons and capes hang elsewhere, so a
 * rocket launcher on the shoulder does not count. */
function hatTop(root: Three.Object3D): number {
	let top = Number.NEGATIVE_INFINITY;
	root.traverse((child) => {
		const mesh = child as Three.SkinnedMesh;
		if (!(mesh.isSkinnedMesh && mesh.userData.rnItem && mesh.visible)) {
			return;
		}
		if (!mesh.skeleton.bones.some((bone) => bone.name === HEAD_BONE)) {
			return;
		}
		mesh.computeBoundingBox();
		if (mesh.boundingBox) {
			top = Math.max(
				top,
				mesh.boundingBox.clone().applyMatrix4(mesh.matrixWorld).max.y
			);
		}
	});
	return top;
}

type Gltf = Awaited<ReturnType<GLTFLoader["loadAsync"]>>;

export interface BuildKit {
	THREE: typeof Three;
	clone: (root: Three.Object3D) => Three.Object3D;
	isDisposed: () => boolean;
	loader: GLTFLoader;
	model: (classId: string) => Promise<Gltf | null>;
	reducedMotion: boolean;
}

/** Builds one merc: the class model, dressed, posed, feet on the floor. */
export async function buildMerc(
	kit: BuildKit,
	figure: StageFigure
): Promise<Built | null> {
	const { THREE, loader, reducedMotion } = kit;
	const gltf = await kit.model(figure.classId);
	if (!gltf || kit.isDisposed()) {
		return null;
	}
	// Clones share the loaded model's geometry and materials: those are freed
	// once, at dispose. What putOn adds is the clone's own.
	const root = kit.clone(gltf.scene);
	root.traverse((child) => {
		const mesh = child as Three.Mesh;
		if (mesh.isMesh) {
			mesh.frustumCulled = false;
		}
	});
	showBodygroups(root);
	const holder = new THREE.Group();
	holder.add(root);

	const breath: Built["breath"] = [];
	let posed = false;
	try {
		noteRestPose(THREE, root);
		const [catalog, stances] = await Promise.all([
			tfCatalog(figure.classId),
			tfStances(figure.classId),
		]);
		const outfit = dressFor(catalog, figure.loadout);
		await putOn(THREE, (url) => loader.loadAsync(url), root, outfit);
		const stance = stanceFor(stances, outfit.held);
		if (stance) {
			const moved = applyStance(root, stance);
			for (const [name, amount] of BREATH_BONES) {
				const part = moved.find((entry) => entry.bone.name === name);
				if (part) {
					breath.push({ amount, base: part.base, bone: part.bone });
				}
			}
			posed = true;
		}
	} catch {
		// No catalog or no poses: the merc plays its own clip instead.
	}
	// TF2 shades cloth, skin and guns alike, with no real metal: an item
	// marked fully metallic would only mirror the room and read black. The
	// loaded model's materials are shared, so this is safe to repeat.
	root.traverse((child) => {
		const mesh = child as Three.Mesh;
		if (!mesh.isMesh) {
			return;
		}
		for (const material of materialsOf(mesh)) {
			const standard = material as Three.MeshStandardMaterial;
			if (standard.isMeshStandardMaterial) {
				standard.metalness = Math.min(standard.metalness, 0.15);
				standard.roughness = Math.max(standard.roughness, 0.55);
			}
		}
	});

	let mixer: Three.AnimationMixer | null = null;
	if (!posed) {
		const clip =
			gltf.animations.find((entry) => entry.name === figure.pose) ??
			gltf.animations.find((entry) => entry.name === "idle") ??
			gltf.animations[0];
		if (clip) {
			mixer = new THREE.AnimationMixer(root);
			const action = mixer.clipAction(clip);
			action.play();
			// Out of step with each other, like a real squad waiting.
			action.time = reducedMotion ? 0 : Math.random() * clip.duration;
			mixer.update(0);
		}
	}

	// Feet on the floor, centred on the holder.
	const box = bodyBox(THREE, root);
	const size = box.getSize(new THREE.Vector3());
	const center = box.getCenter(new THREE.Vector3());
	// Where a name tag hangs: over the head bone, clear of the bare head and
	// of a hat. Measured here, in the stand pose, before the model moves.
	const head = root.getObjectByName(HEAD_BONE) ?? null;
	const headAt = head
		? new THREE.Vector3().setFromMatrixPosition(head.matrixWorld).y
		: box.max.y;
	const headLift = Math.min(Math.max(0, box.max.y - headAt), size.y * 0.3);
	const crown = Math.min(
		Math.max(0, hatTop(root) - box.max.y),
		size.y * CROWN_MOST
	);
	root.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));

	return {
		breath,
		classId: figure.classId,
		clips: gltf.animations,
		crown,
		head,
		headLift,
		height: size.y,
		holder,
		key: figureKey(figure),
		mixer,
		root,
		taunt: null,
		phase: Math.random() * Math.PI * 2,
		place: { row: 0, scale: 1, shadow: null, x: 0, z: 0 },
		release(this: Built) {
			this.taunt?.mixer.stopAllAction();
			this.taunt = null;
			mixer?.stopAllAction();
			holder.removeFromParent();
			root.traverse((child) => {
				const mesh = child as Three.Mesh;
				if (mesh.isMesh && mesh.userData.rnItem) {
					mesh.geometry.dispose();
					for (const material of materialsOf(mesh)) {
						disposeMaterial(THREE, material);
					}
				}
			});
		},
	};
}
