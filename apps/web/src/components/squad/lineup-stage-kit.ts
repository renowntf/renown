// The parts of the squad lineup's stage (lineup-stage.ts) that do not need
// the stage itself: the room's light, the blob shadow, and building one merc
// in their class model, dressed in their loadout and standing in TF2's
// stand pose for the weapon in their hands (titan.tf's stage, lib/tf-stage,
// dresses and poses him).

import type { TfClassId, TfClassLoadout } from "@renown/game-data";
import type * as Three from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

import type { ModelFiles } from "@/lib/model-files";
import { roomReflection } from "@/lib/room-reflection";
import { ITEM_MARK } from "@/lib/tf-stage/dress";
import type { StageKit } from "@/lib/tf-stage/kit";
import type { BuiltMerc } from "@/lib/tf-stage/merc-build";
import { tfCatalog } from "@/lib/tf-stage-renown/catalog";
import { buildRenownMerc } from "@/lib/tf-stage-renown/merc";

import { materialsOf } from "../portal/merc-stage-kit";
import type { PairPart } from "./lineup-stage-pairs";
import type { HeldProp } from "./lineup-stage-prop";
import { holdsAsStock } from "./taunt-weapons";

export interface StageFigure {
	classId: TfClassId;
	/** The place's index in the whole lineup. */
	column: number;
	forward: boolean;
	/** The class loadout the merc wears; empty wears stock. */
	loadout: TfClassLoadout;
	/** Sideways from its place in the rank, in the rank's columns. */
	nudge: number;
	/** For a merc with nothing to hold (no catalog): the clip he plays. */
	pose: "idle" | "proud";
	/** The Catalog pose he stands in, as his public look answers it
	 * (poses.ts). No part of figureKey: a new pose rebuilds nobody. */
	poseId?: string;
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
	/** The merc's class: a taunt's file is per class. */
	classId: string;
	/** The class model's own clips ("idle", "proud"), for a taunt to play. */
	clips: readonly Three.AnimationClip[];
	/** How far a hat stands over the bare head, in model units. */
	crown: number;
	/** The head bone, which a name tag over the head follows; null when the
	 * model has none. */
	head: Three.Object3D | null;
	/** From the head bone up to the top of the bare head, in model units. */
	headLift: number;
	/** The body's height in model units, hats and weapons left out. */
	height: number;
	holder: Three.Group;
	/** Whether the weapon in his hands stands as his stock one does, so his
	 * weapon taunt can keep it in hand (taunt-weapons.ts, holdsAsStock). */
	holdsAsStock: boolean;
	key: string;
	/** The merc as titan.tf's stage built him: he breathes in his stand
	 * pose, or plays a clip; a taunt puts both on hold. */
	merc: BuiltMerc;
	/** His part in a taunt with another merc, away from his place. */
	pair: PairPart | null;
	/** Where it stands: set by the stage each time it is placed. */
	place: {
		/** How much larger than his class he stands, his rank left out. */
		grow: number;
		row: number;
		/** The rank's size on screen, the front rank being 1. */
		scale: number;
		shadow: Three.Mesh | null;
		/** The model's scale. */
		size: number;
		x: number;
		yaw: number;
		z: number;
	};
	release: () => void;
	/** The model itself, under the holder. */
	root: Three.Object3D;
	/** The taunt playing on it now; its stand pose and breathing wait. */
	taunt: {
		action: Three.AnimationAction;
		/** The clock's time it was last moved on, and when it ends. */
		at: number;
		ends: number;
		/** What it put away (the weapon), to show again when it ends. */
		hidden: Three.Object3D[];
		mixer: Three.AnimationMixer;
		/** What the taunt is done with (a banjo), gone when it ends. */
		prop?: HeldProp | null;
	} | null;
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
	const room = await roomReflection(THREE, renderer);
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
		if (!mesh.isMesh || mesh.userData[ITEM_MARK]) {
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
		if (!(mesh.isSkinnedMesh && mesh.userData[ITEM_MARK] && mesh.visible)) {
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

export interface BuildKit {
	isDisposed: () => boolean;
	kit: StageKit;
	/** The stage's model downloads, with tries (lib/model-files). */
	loader: ModelFiles;
	model: (classId: string) => Promise<GLTF | null>;
	reducedMotion: boolean;
}

/** Builds one merc: the class model, dressed, posed, feet on the floor. */
export async function buildMerc(
	{ isDisposed, kit, loader, model, reducedMotion }: BuildKit,
	figure: StageFigure
): Promise<Built | null> {
	const { THREE } = kit;
	const gltf = await model(figure.classId);
	if (!gltf || isDisposed()) {
		return null;
	}
	// The stage clones the class model: the clone shares its geometry and
	// materials, freed once at dispose. What he wears is his own.
	const merc = await buildRenownMerc({
		gltf,
		kit,
		load: (url) => loader.loadAsync(url),
		reducedMotion,
		spec: {
			classId: figure.classId,
			clip: figure.pose,
			loadout: figure.loadout,
		},
	});
	// Fetched once: the build above has it already.
	const catalog = await tfCatalog(figure.classId).catch(() => null);
	const { root } = merc;
	root.traverse((child) => {
		const mesh = child as Three.Mesh;
		if (mesh.isMesh) {
			mesh.frustumCulled = false;
		}
	});
	const holder = new THREE.Group();
	holder.add(root);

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
		classId: figure.classId,
		clips: gltf.animations,
		crown,
		head,
		headLift,
		height: size.y,
		holder,
		holdsAsStock: holdsAsStock(catalog, figure.loadout),
		key: figureKey(figure),
		merc,
		pair: null,
		place: {
			grow: 1,
			row: 0,
			scale: 1,
			shadow: null,
			size: 1,
			x: 0,
			yaw: 0,
			z: 0,
		},
		release(this: Built) {
			this.taunt?.mixer.stopAllAction();
			this.taunt?.prop?.drop();
			this.taunt = null;
			this.pair = null;
			holder.removeFromParent();
			merc.release();
		},
		root,
		taunt: null,
	};
}
