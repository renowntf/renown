// Where worn items (hats, shields, medals, boots) sit on a merc built by
// titan.tf's stage, measured on the real GLBs against TF2's own bonemerge
// rule. Node only: the Demoman check (demo-check.test.ts) uses it.

import { type Matrix4, type Object3D, type SkinnedMesh, Vector3 } from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

import { HELD_MARK, ITEM_MARK } from "../tf-stage/dress";
import type { BuiltMerc } from "../tf-stage/merc-build";
import { drawnMeshes, nearestGap } from "./grip";

/** The worn items' meshes as drawn now: every item mesh but the weapon in
 * his hands. */
export function wornMeshes(merc: BuiltMerc): SkinnedMesh[] {
	return drawnMeshes(
		merc.root,
		(mesh) => Boolean(mesh.userData[ITEM_MARK]) && !mesh.userData[HELD_MARK]
	);
}

const byText = (a: string, b: string) => a.localeCompare(b);

/** The names of the bones the meshes ride, sorted, each once. */
export function carrierNames(meshes: readonly SkinnedMesh[]): string[] {
	const names = new Set(
		meshes.flatMap((mesh) => mesh.skeleton.bones.map((bone) => bone.name))
	);
	return [...names].sort(byText);
}

/** Bones the meshes ride that are not the merc's own (an item's copy left
 * behind), by name. */
export function foreignBones(
	merc: BuiltMerc,
	meshes: readonly SkinnedMesh[]
): string[] {
	const own = new Set<Object3D>();
	merc.root.traverse((node) => {
		own.add(node);
	});
	return meshes.flatMap((mesh) =>
		mesh.skeleton.bones.filter((bone) => !own.has(bone)).map((b) => b.name)
	);
}

/** The nearest vertex of the meshes to one of the merc's bones, in cm. */
export function gapToBone(
	merc: BuiltMerc,
	meshes: readonly SkinnedMesh[],
	bone: string
): number {
	const at = merc.root.getObjectByName(bone);
	if (!at) {
		return Number.POSITIVE_INFINITY;
	}
	return nearestGap(meshes, at.getWorldPosition(new Vector3()));
}

export interface EngineMiss {
	/** Vertices checked: those on bones that reach one the class has. */
	checked: number;
	/** The farthest any of them is from where TF2 draws it, in cm. */
	miss: number;
}

/**
 * Each item bone's world matrix as TF2 sets it: a bone the class has takes
 * the class bone's (bonemerge); any other rides its parent by its own rest
 * offset in the item model. Null for a bone with no merged bone above it.
 */
function engineBones(
	merc: BuiltMerc,
	item: Object3D
): (bone: Object3D) => Matrix4 | null {
	const done = new Map<Object3D, Matrix4 | null>();
	const worldOf = (bone: Object3D): Matrix4 | null => {
		if (done.has(bone)) {
			return done.get(bone) ?? null;
		}
		const carrier = merc.root.getObjectByName(bone.name);
		let world: Matrix4 | null = null;
		if (carrier) {
			world = carrier.matrixWorld.clone();
		} else if (bone.parent && bone.parent !== item) {
			const above = worldOf(bone.parent);
			world = above ? above.clone().multiply(bone.matrix) : null;
		}
		done.set(bone, world);
		return world;
	};
	return worldOf;
}

/**
 * How far an item's vertices are from where TF2 draws them: each item bone
 * placed as engineBones says, and each vertex skinned by that matrix times
 * the bone's poseToBone (the GLB's inverse bind matrix, from the model's
 * bind space). Vertices on a bone with no merged bone above it are not
 * checked. `reference` is the same item model loaded afresh; `meshes` are
 * its meshes on the merc, in the model's own order.
 */
export function engineMiss(
	merc: BuiltMerc,
	meshes: readonly SkinnedMesh[],
	reference: GLTF
): EngineMiss {
	const own = drawnMeshes(reference.scene, () => true);
	if (own.length !== meshes.length) {
		return { checked: 0, miss: Number.POSITIVE_INFINITY };
	}
	merc.root.updateMatrixWorld(true);
	const worldOf = engineBones(merc, reference.scene);
	let checked = 0;
	let miss = 0;
	const raw = new Vector3();
	const want = new Vector3();
	const part = new Vector3();
	const drawn = new Vector3();
	own.forEach((source, index) => {
		const mesh = meshes[index] as SkinnedMesh;
		const toWorld = source.skeleton.bones.map((bone, boneIndex) => {
			const world = worldOf(bone);
			return world
				? world
						.clone()
						.multiply(source.skeleton.boneInverses[boneIndex] as Matrix4)
						.multiply(source.bindMatrix)
				: null;
		});
		const position = source.geometry.getAttribute("position");
		const joints = source.geometry.getAttribute("skinIndex");
		const weights = source.geometry.getAttribute("skinWeight");
		for (let vertex = 0; vertex < position.count; vertex += 1) {
			raw.fromBufferAttribute(position, vertex);
			want.set(0, 0, 0);
			let whole = true;
			for (let slot = 0; slot < 4; slot += 1) {
				const weight = weights.getComponent(vertex, slot);
				if (weight === 0) {
					continue;
				}
				const matrix = toWorld[joints.getComponent(vertex, slot)];
				if (!matrix) {
					whole = false;
					break;
				}
				want.addScaledVector(part.copy(raw).applyMatrix4(matrix), weight);
			}
			if (!whole) {
				continue;
			}
			mesh.getVertexPosition(vertex, drawn).applyMatrix4(mesh.matrixWorld);
			checked += 1;
			miss = Math.max(miss, drawn.distanceTo(want) * 100);
		}
	});
	return { checked, miss };
}

/** The class's body group parts shown now, as group/choice ("demo/0", the
 * Demoman's body and head). */
export function shownParts(merc: BuiltMerc): string[] {
	const out: string[] = [];
	merc.root.traverse((node) => {
		const { bodygroup, choice } = node.userData;
		if (bodygroup !== undefined && node.visible) {
			out.push(`${bodygroup}/${choice}`);
		}
	});
	return out.sort(byText);
}
