// The prop of a taunt on the lineup's stage (lineup-stage-taunts.ts): the
// Engineer's banjo, the Heavy's belt. It is a small model of its own, beside
// the taunt's animation ("<id>-prop.glb"), loaded with it and only then.
//
// The class models have bones for TF2's props (prop_bone, weapon_bone and the
// ones under them), and the taunt's animation moves those as it moves his
// arms. So a prop is bound to the merc's own bones of the same names, as TF2
// bonemerges it, and needs no animation of its own.
//
// No React and no markup here.

import type * as Three from "three";

import { boneKey } from "@/lib/tf-stage/dress";
import { disposeTree, eachBone, skinnedMeshes } from "@/lib/tf-stage/tree";

export interface HeldProp {
	/** Takes it off the merc and frees it. */
	drop: () => void;
	/** The part of a taunt's clip that moves the prop. */
	moves: (clip: Three.AnimationClip) => Three.AnimationClip;
}

/** Puts a prop on a merc. It takes the model's meshes: load it for each play
 * (the page keeps the file). */
export function holdProp(
	THREE: typeof Three,
	merc: Three.Object3D,
	model: Three.Object3D
): HeldProp {
	const own = new Map<string, Three.Bone>();
	eachBone(merc, (bone) => {
		const key = boneKey(bone.name);
		if (!own.has(key)) {
			own.set(key, bone);
		}
	});
	const ridden = new Set<string>();
	const meshes = skinnedMeshes(model);
	for (const mesh of meshes) {
		const { boneInverses, bones } = mesh.skeleton;
		const carried = bones.map((bone) => {
			const carrier = own.get(boneKey(bone.name));
			if (carrier) {
				ridden.add(carrier.name);
			}
			// One the class lacks carries nothing: taunts.test.ts reads the files.
			return carrier ?? bone;
		});
		mesh.bind(new THREE.Skeleton(carried, boneInverses), new THREE.Matrix4());
		mesh.frustumCulled = false;
		merc.add(mesh);
	}
	return {
		drop() {
			for (const mesh of meshes) {
				mesh.removeFromParent();
				mesh.skeleton.dispose();
				disposeTree(THREE, mesh);
			}
		},
		moves: (clip) =>
			new THREE.AnimationClip(
				`${clip.name}-prop`,
				clip.duration,
				clip.tracks.filter((track) =>
					ridden.has(track.name.slice(0, track.name.lastIndexOf(".")))
				)
			),
	};
}
