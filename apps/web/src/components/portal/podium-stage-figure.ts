// One merc of the podium stood up: their class's model, cloned, dressed in
// their TF2 loadout and posed (merc-stage-pose), measured, turned in towards
// first and given a soft shadow under the feet. podium-stage.ts places them.

import type { TfClassId, TfClassLoadout } from "@renown/game-data";
import type * as Three from "three";

import type { DressedMerc } from "./merc-dress";
import { idleClip } from "./merc-stage-kit";
import { type BreathPart, dressInStance } from "./merc-stage-pose";

/** One merc on the podium. */
export interface PodiumFigure {
	classId: TfClassId;
	/** What the merc wears for this class; empty is stock. */
	loadout: TfClassLoadout;
	/** 0 first, 1 second, 2 third. */
	place: 0 | 1 | 2;
}

/** A merc stood up, ready to place. */
export interface Built {
	breath: BreathPart[];
	classId: string;
	dressed: DressedMerc | null;
	/** The body's size in model units, hats and weapons left out. */
	height: number;
	holder: Three.Group;
	mixer: Three.AnimationMixer | null;
	width: number;
}

/** The camera looks down this far, so the feet sit on the plinth's top. */
export const TILT = (8 * Math.PI) / 180;

/** Each place turns a little in, towards first; all keep the held weapon
 * side-on, as in TF2's loadout. Radians about the merc's upright. */
const PLACE_YAW: readonly [number, number, number] = [-0.38, -0.12, -0.62];
/** A class whose stand pose points the gun at the camera turns further. */
const CLASS_YAW: Partial<Record<string, number>> = { heavy: -0.95 };

interface Gltf {
	animations: Three.AnimationClip[];
	scene: Three.Object3D;
}

/** A soft dark blob for under each merc's feet. */
function shadowTexture(THREE: typeof Three): Three.Texture {
	const size = 128;
	const paint = document.createElement("canvas");
	paint.width = size;
	paint.height = size;
	const context = paint.getContext("2d");
	if (context) {
		const half = size / 2;
		const gradient = context.createRadialGradient(
			half,
			half,
			0,
			half,
			half,
			half
		);
		gradient.addColorStop(0, "rgba(14, 8, 4, 0.62)");
		gradient.addColorStop(0.5, "rgba(14, 8, 4, 0.3)");
		gradient.addColorStop(1, "rgba(14, 8, 4, 0)");
		context.fillStyle = gradient;
		context.fillRect(0, 0, size, size);
	}
	const texture = new THREE.CanvasTexture(paint);
	texture.colorSpace = THREE.SRGBColorSpace;
	return texture;
}

/**
 * The body's bounds in this pose, without hats or the weapon, so a tall hat
 * does not shrink the merc; the feet are the lowest of everything, so boots
 * that reach below the body stand on the plinth. Skinned meshes cache their
 * bounds, so compute them for this pose.
 */
function bodyBounds(THREE: typeof Three, merc: Three.Object3D): Three.Box3 {
	merc.updateMatrixWorld(true);
	const body = new THREE.Box3();
	const all = new THREE.Box3();
	merc.traverse((child) => {
		const mesh = child as Three.SkinnedMesh;
		if (!(mesh.isMesh && mesh.visible)) {
			return;
		}
		if (mesh.isSkinnedMesh) {
			mesh.computeBoundingBox();
		}
		all.expandByObject(mesh);
		if (!mesh.userData.rnItem) {
			body.expandByObject(mesh);
		}
	});
	if (body.isEmpty()) {
		body.setFromObject(merc);
	}
	body.min.y = all.isEmpty() ? body.min.y : Math.min(all.min.y, body.min.y);
	return body;
}

export function createFigureMaker({
	THREE,
	clone,
	load,
	model,
	reducedMotion,
}: {
	THREE: typeof Three;
	/** SkeletonUtils' clone, so each place poses its own skeleton. */
	clone: (source: Three.Object3D) => Three.Object3D;
	/** Loads one item model, for the loadout. */
	load: (url: string) => Promise<{ scene: Three.Object3D }>;
	/** The class's merc model, loaded once per class; null if it failed. */
	model: (classId: string) => Promise<Gltf | null>;
	reducedMotion: boolean;
}) {
	const blob = shadowTexture(THREE);
	const blobGeometry = new THREE.PlaneGeometry(1, 1);
	const blobMaterial = new THREE.MeshBasicMaterial({
		depthWrite: false,
		map: blob,
		transparent: true,
	});

	// ---------- Standing a merc up ----------
	async function build(
		figure: PodiumFigure,
		current: () => boolean
	): Promise<Built | null> {
		const gltf = await model(figure.classId);
		if (!(gltf && current())) {
			return null;
		}
		const merc = clone(gltf.scene);
		const worn = await dressInStance(
			THREE,
			load,
			merc,
			figure.classId,
			figure.loadout,
			{ current }
		);
		if (!worn) {
			return null;
		}
		const { breath, dressed, posed } = worn;
		if (!current()) {
			dressed?.undress();
			return null;
		}
		merc.traverse((child) => {
			const mesh = child as Three.Mesh;
			if (mesh.isMesh) {
				mesh.frustumCulled = false;
			}
		});

		let mixer: Three.AnimationMixer | null = null;
		const clip = posed ? undefined : idleClip(gltf.animations);
		if (clip) {
			mixer = new THREE.AnimationMixer(merc);
			const action = mixer.clipAction(clip).play();
			action.time = reducedMotion
				? 0
				: ((figure.place * 0.37 + 0.11) % 1) * clip.duration;
			mixer.update(0);
		}

		const body = bodyBounds(THREE, merc);
		const size = body.getSize(new THREE.Vector3());
		// Stand the merc by the hips, not by the middle of the body's box: a
		// Heavy's arms reach out to the gun, but his feet stay under him.
		const center = body.getCenter(new THREE.Vector3());
		const hips = merc.getObjectByName("bip_pelvis");
		if (hips) {
			// The merc has no parent yet: world space is the box's space.
			const at = hips.getWorldPosition(new THREE.Vector3());
			center.x = at.x;
			center.z = at.z;
		}
		merc.position.sub(new THREE.Vector3(center.x, body.min.y, center.z));

		const turn = new THREE.Group();
		turn.add(merc);
		turn.rotation.y = CLASS_YAW[figure.classId] ?? PLACE_YAW[figure.place];
		const holder = new THREE.Group();
		holder.add(turn);
		holder.rotation.x = TILT;
		const shadow = new THREE.Mesh(blobGeometry, blobMaterial);
		shadow.rotation.x = -Math.PI / 2;
		shadow.position.y = size.y * 0.002;
		const foot = Math.max(size.x, size.z, size.y * 0.32);
		shadow.scale.set(foot * 1.1, foot * 0.7, 1);
		holder.add(shadow);
		holder.visible = false;

		return {
			breath,
			classId: figure.classId,
			dressed,
			height: size.y,
			holder,
			mixer,
			width: Math.max(size.x, size.z),
		};
	}

	function release(built: Built) {
		built.mixer?.stopAllAction();
		built.holder.removeFromParent();
		// The clone shares the body's geometry and materials with the loaded
		// model (those go at dispose); what it wears is its own.
		built.dressed?.undress();
	}

	return {
		build,
		dispose() {
			blobGeometry.dispose();
			blobMaterial.dispose();
			blob.dispose();
		},
		release,
	};
}
