import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import type { Built } from "./lineup-stage-kit";
import { endTaunt, startTaunt } from "./lineup-stage-taunts";

// A prop on a merc, with a made-up merc of two bones and no real files.

/** A skinned mesh that rides one bone. */
function meshOn(bone: THREE.Bone): THREE.SkinnedMesh {
	const geometry = new THREE.BoxGeometry(1, 1, 1);
	const { count } = geometry.getAttribute("position");
	const weights = Array.from({ length: count }, () => [1, 0, 0, 0]).flat();
	geometry.setAttribute(
		"skinIndex",
		new THREE.Uint16BufferAttribute(new Uint16Array(count * 4), 4)
	);
	geometry.setAttribute(
		"skinWeight",
		new THREE.Float32BufferAttribute(weights, 4)
	);
	const mesh = new THREE.SkinnedMesh(
		geometry,
		new THREE.MeshStandardMaterial()
	);
	mesh.bind(
		new THREE.Skeleton([bone], [new THREE.Matrix4()]),
		new THREE.Matrix4()
	);
	return mesh;
}

/** A merc with an arm and the bone TF2 carries a prop on, and a taunt that
 * lifts both. */
function stage() {
	const root = new THREE.Group();
	const arm = new THREE.Bone();
	arm.name = "bip_hand_R";
	const carrier = new THREE.Bone();
	carrier.name = "prop_bone";
	root.add(arm, carrier);
	const built = { root, taunt: null } as unknown as Built;
	const lift = (name: string) =>
		new THREE.VectorKeyframeTrack(
			`${name}.position`,
			[0, 1],
			[0, 50, 0, 0, 50, 0]
		);
	const clip = new THREE.AnimationClip("banjo", 1, [
		lift("bip_hand_R"),
		lift("prop_bone"),
	]);
	const prop = new THREE.Group();
	const bone = new THREE.Bone();
	bone.name = "Prop_Bone";
	const mesh = meshOn(bone);
	prop.add(bone, mesh);
	return { arm, built, carrier, clip, mesh, prop, root };
}

const TAUNT = { file: "banjo.glb", seconds: 0 };

describe("a taunt's prop", () => {
	test("rides the merc's own bone, and goes when the taunt ends", () => {
		const { built, carrier, clip, mesh, prop, root } = stage();
		let freed = 0;
		mesh.geometry.addEventListener("dispose", () => {
			freed += 1;
		});
		startTaunt(THREE, built, { clip, keepsWeapon: false, prop }, TAUNT, false);
		expect(mesh.parent).toBe(root);
		expect(mesh.visible).toBe(true);
		expect(mesh.skeleton.bones).toEqual([carrier]);
		endTaunt(built);
		expect(mesh.parent).toBeNull();
		expect(freed).toBe(1);
	});

	test("is in its place at once, while he still fades in", () => {
		const { arm, built, carrier, clip, prop } = stage();
		startTaunt(THREE, built, { clip, keepsWeapon: false, prop }, TAUNT, false);
		expect(carrier.position.y).toBeCloseTo(50);
		expect(arm.position.y).toBeCloseTo(0);
	});

	test("is there with reduced motion too", () => {
		const { built, carrier, clip, mesh, prop, root } = stage();
		startTaunt(THREE, built, { clip, keepsWeapon: false, prop }, TAUNT, true);
		expect(mesh.parent).toBe(root);
		expect(carrier.position.y).toBeCloseTo(50);
	});
});
