// The check that the Tank's 3D preview has its treads and bomb mechanism.
// TF2 draws boss_tank.mdl with three more models bonemerged onto it: the
// treads (tank_track_l.mdl and tank_track_r.mdl, on the tank's
// tank_track_L and tank_track_R joints) and the bomb mechanism
// (bomb_mechanism.mdl, on turret_bone). robots/models/tank.glb carries each
// as a skinned part of its own on that joint; the stage shows the GLB as it
// is (merc-stage-scene, body groups at choice 0). A part is there when a
// drawn mesh rides its joint: most of its vertices weighted mainly to it.

import type * as Three from "three";

import { drawnMeshes } from "@/lib/tf-stage/mesh-gap";

/** A model TF2 bonemerges onto the Tank. */
export interface TankPart {
	/** The tank joint it rides. */
	bone: string;
	/** Its material, as the GLB names it. */
	material: string;
	name: string;
}

export const TANK_PARTS: readonly TankPart[] = [
	{
		bone: "tank_track_L",
		material: "models/bots/boss_bot/tank_tracks",
		name: "left tread",
	},
	{
		bone: "tank_track_R",
		material: "models/bots/boss_bot/tank_tracks",
		name: "right tread",
	},
	{
		bone: "turret_bone",
		material: "models/bots/boss_bot/tankbody2",
		name: "bomb mechanism",
	},
];

/** The joint a vertex is weighted to most. */
function mainBone(mesh: Three.SkinnedMesh, index: number): string | undefined {
	const joints = mesh.geometry.getAttribute("skinIndex");
	const weights = mesh.geometry.getAttribute("skinWeight");
	let best = -1;
	let bone: number | undefined;
	for (let lane = 0; lane < joints.itemSize; lane += 1) {
		const weight = weights.getComponent(index, lane);
		if (weight > best) {
			best = weight;
			bone = joints.getComponent(index, lane);
		}
	}
	return bone === undefined ? undefined : mesh.skeleton.bones[bone]?.name;
}

/** The joint most of a mesh's vertices are weighted to. */
export function ridingBone(mesh: Three.SkinnedMesh): string | undefined {
	const counts = new Map<string, number>();
	const { count } = mesh.geometry.getAttribute("position");
	for (let index = 0; index < count; index += 1) {
		const bone = mainBone(mesh, index);
		if (bone) {
			counts.set(bone, (counts.get(bone) ?? 0) + 1);
		}
	}
	let top: string | undefined;
	let most = 0;
	for (const [bone, seen] of counts) {
		if (seen > most) {
			most = seen;
			top = bone;
		}
	}
	return top;
}

function materialNames(mesh: Three.SkinnedMesh): string[] {
	const materials = Array.isArray(mesh.material)
		? mesh.material
		: [mesh.material];
	return materials.map((material) => material.name);
}

/** The parts of TANK_PARTS the Tank, as drawn now, lacks, by name; empty
 * when it has them all. */
export function tankPartsMissing(tank: Three.Object3D): string[] {
	const meshes = drawnMeshes(tank, () => true);
	return TANK_PARTS.filter(
		(part) =>
			!meshes.some(
				(mesh) =>
					materialNames(mesh).includes(part.material) &&
					ridingBone(mesh) === part.bone
			)
	).map((part) => part.name);
}
