// Dresses a class model in TF2 items: hats, miscs and weapons, each loaded
// from its own small GLB and bound to the class's own skeleton the way TF2
// bonemerges items, so they follow the pose and the breathing.

import type * as Three from "three";

import { itemModelUrl } from "./assets";
import { showWornBodygroups, wearBodygroups } from "./bodygroups";
import { paintItem } from "./materials";
import type { TeamSkin } from "./team-skins";
import { disposeTree, eachBone, findUp, skinnedMeshes } from "./tree";

/** One item to put on, by its TF2 model path. */
export interface StageItem {
	/** Body groups of the class model this item sets, by name, to the choice
	 * TF2 shows, such as { hat: 1 } (a choice the model has no mesh for is
	 * blank, so the group is hidden). */
	bodygroups?: Readonly<Record<string, number>>;
	/** The weapon in the merc's hands, which a taunt can put away. */
	held?: boolean;
	/** TF2 model path under models/ without .mdl, such as
	 * "player/items/soldier/soldier_hat". */
	model: string;
	/** Paint colour as 0xRRGGBB, for paintable items. */
	paint?: number;
}

/** Marks a mesh as an item, not part of the class's body. */
export const ITEM_MARK = "stageItem";

/** Marks an item mesh as the weapon in the merc's hands (StageItem.held),
 * so a stage can put it away when the merc has no pose to hold it in. */
export const HELD_MARK = "stageHeld";

const REST_KEY = "stageRestPose";

/** The class model's own bones by name, noted before any item is put on,
 * so an item's bones of the same name never stand in for them. */
interface RestPose {
	bones: Map<string, Three.Bone>;
}

/**
 * Notes the class model's own skeleton: each bone by name, the first of a
 * name winning. Call it right after the model loads, before putOn adds
 * item bones of the same names.
 */
export function noteRestPose(merc: Three.Object3D) {
	const bones = new Map<string, Three.Bone>();
	eachBone(merc, (bone) => {
		if (!bones.has(bone.name)) {
			bones.set(bone.name, bone);
		}
	});
	merc.userData[REST_KEY] = { bones } satisfies RestPose;
}

function restPose(merc: Three.Object3D): RestPose {
	if (!merc.userData[REST_KEY]) {
		noteRestPose(merc);
	}
	return merc.userData[REST_KEY] as RestPose;
}

/** Whether an item's bone follows the class's bone of that name: every bone
 * the class model itself has, as TF2's bonemerge matches them (the body,
 * weapon_bone and the weapon parts the class animates, weapon_targe for a
 * shield, medal_bone, the prp_ and hlp_ bones of coats and packs). */
function followsMerc(pose: RestPose, name: string): boolean {
	return pose.bones.has(name);
}

function fallbackBone(
	pose: RestPose,
	item: Three.Object3D
): string | undefined {
	if (item.getObjectByName("weapon_bone") && pose.bones.has("weapon_bone")) {
		return "weapon_bone";
	}
	if (pose.bones.has("bip_pelvis")) {
		return "bip_pelvis";
	}
	return pose.bones.keys().next().value;
}

/**
 * The bind inverse for one of an item's bones once the class's bone `name`
 * carries it. Every bone uses its own matrix: some items' bones rest away
 * from their bind pose, so no one bone can stand for all.
 */
function carriedInverse(
	item: Three.Object3D,
	bone: Three.Bone,
	own: Three.Matrix4,
	name: string
): Three.Matrix4 {
	if (bone.name === name) {
		return own.clone();
	}
	// Not above it (a loose bone given to the gun or the pelvis): the item's
	// own bone of that name, if it has one, by the rest pose.
	const carrier =
		findUp(bone.parent, (at) => at.name === name) ?? item.getObjectByName(name);
	if (!carrier) {
		return own.clone();
	}
	return carrier.matrixWorld
		.clone()
		.invert()
		.multiply(bone.matrixWorld)
		.multiply(own);
}

/**
 * Binds every skinned mesh of an item to the class's bones of the same name,
 * the way TF2 bonemerges. Each vertex sits on the item's own bone by the
 * item's rest pose, and the class's bone of that name carries it. A bone the
 * class lacks (a jiggle bone, a gun's moving part) rides along with the
 * nearest bone above it that the class has.
 */
function bonemerge(
	THREE: typeof Three,
	merc: Three.Object3D,
	pose: RestPose,
	item: Three.Object3D,
	held: boolean
): Three.SkinnedMesh[] {
	item.updateMatrixWorld(true);
	// A loose bone (a weapon's stat clock) rides the gun if the item is one.
	const fallback = fallbackBone(pose, item);
	const carrierName = (bone: Three.Bone): string | undefined =>
		findUp(bone, (at) => followsMerc(pose, at.name))?.name ?? fallback;
	const placed: Three.SkinnedMesh[] = [];
	for (const mesh of skinnedMeshes(item)) {
		const { boneInverses, bones } = mesh.skeleton;
		const names = bones.map(carrierName);
		if (bones.length === 0 || names.some((name) => !name)) {
			continue;
		}
		const carried = names.map(
			(name) => pose.bones.get(name as string) as Three.Bone
		);
		const inverses = bones.map((bone, index) =>
			carriedInverse(
				item,
				bone,
				boneInverses[index] as Three.Matrix4,
				names[index] as string
			)
		);
		mesh.bind(new THREE.Skeleton(carried, inverses), new THREE.Matrix4());
		mesh.frustumCulled = false;
		mesh.userData[ITEM_MARK] = true;
		mesh.userData[HELD_MARK] = held;
		placed.push(mesh);
	}
	for (const mesh of placed) {
		merc.add(mesh);
	}
	return placed;
}

export interface Dressed {
	/** Takes everything put on back off, and frees it. */
	undress: () => void;
}

/**
 * Loads the items' models and puts them on the class model, in the team's
 * skin when `skin` is given (BLU; RED is the models' own). Each item's body
 * group choices are set as its model goes on, never for a model that fails
 * to load (it is left off, and the hair or head it would have hidden
 * stays); an item with no model of its own sets them at once. Answers once
 * every load has settled; undress takes off the models and their choices,
 * and each group then shows what is still worn.
 */
export async function putOn(
	THREE: typeof Three,
	load: (url: string) => Promise<{ scene: Three.Object3D }>,
	base: string,
	merc: Three.Object3D,
	items: readonly StageItem[],
	skin: TeamSkin | null = null
): Promise<Dressed> {
	// Choice 0 of every group, bar what is already worn.
	showWornBodygroups(merc);
	const takeOff: (() => void)[] = [];
	const added: Three.Object3D[] = [];
	const pose = restPose(merc);
	await Promise.all(
		items.map(async (item) => {
			if (!item.model) {
				takeOff.push(wearBodygroups(merc, item.bodygroups));
				return;
			}
			try {
				const gltf = await load(itemModelUrl(base, item.model));
				await skin?.wearItem(gltf.scene);
				paintItem(THREE, gltf.scene, item.paint);
				const placed = bonemerge(
					THREE,
					merc,
					pose,
					gltf.scene,
					item.held === true
				);
				added.push(...placed);
				if (placed.length > 0) {
					takeOff.push(wearBodygroups(merc, item.bodygroups));
				}
			} catch {
				// Left off: the merc still stands.
			}
		})
	);
	return {
		undress() {
			for (const off of takeOff.splice(0)) {
				off();
			}
			for (const mesh of added.splice(0)) {
				mesh.removeFromParent();
				disposeTree(THREE, mesh);
			}
		},
	};
}
