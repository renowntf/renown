// TF2 items worn by a robot on the stage, such as the season's B.M.O.C. on a
// community boss. A robot comes with no loadout, so titan.tf's stage
// (lib/tf-stage) never dresses it; this bone-merges the items onto the
// robot's own skeleton the way TF2 does, so they ride its idle.
// Robots are built in metres, TF2's items in inches under a 0.0254 root, so
// each item bone's space is scaled to the robot's bone of that name and the
// hat keeps its size.

import type * as Three from "three";

import { paintItem } from "@/lib/tf-stage/materials";
import { TF_ASSET_URL } from "@/lib/tf-stage-renown/catalog";

/** Marks a mesh as a worn item, shaded as cloth, not plating
 * (merc-stage-look.ts). */
export const ROBOT_ITEM_MARK = "rnItem";

/** The robot's bones by name, and each one's inverse in the model's space,
 * read before the idle plays. */
interface RobotPose {
	bones: Map<string, Three.Bone>;
	inverses: Map<string, Three.Matrix4>;
}

function robotPose(THREE: typeof Three, robot: Three.Object3D): RobotPose {
	robot.updateMatrixWorld(true);
	const toModel = robot.matrixWorld.clone().invert();
	const bones = new Map<string, Three.Bone>();
	const inverses = new Map<string, Three.Matrix4>();
	robot.traverse((child) => {
		const bone = child as Three.Bone;
		if (bone.isBone && !bones.has(bone.name)) {
			bones.set(bone.name, bone);
			inverses.set(
				bone.name,
				new THREE.Matrix4().multiplyMatrices(toModel, bone.matrixWorld).invert()
			);
		}
	});
	return { bones, inverses };
}

/** The robot's bone that carries one of an item's bones: the nearest bone
 * above it (itself included) that the robot's body has, else the pelvis. */
function carrier(pose: RobotPose, bone: Three.Object3D): string | undefined {
	let at: Three.Object3D | null = bone;
	while (at) {
		if (at.name.startsWith("bip_") && pose.bones.has(at.name)) {
			return at.name;
		}
		at = at.parent;
	}
	return pose.bones.has("bip_pelvis") ? "bip_pelvis" : undefined;
}

/** Binds each skinned mesh of an item to the robot's bones; answers whether
 * any of it went on. */
function bonemerge(
	THREE: typeof Three,
	robot: Three.Object3D,
	pose: RobotPose,
	item: Three.Object3D
): boolean {
	item.updateMatrixWorld(true);
	const skinned: Three.SkinnedMesh[] = [];
	item.traverse((child) => {
		const mesh = child as Three.SkinnedMesh;
		if (mesh.isSkinnedMesh && mesh.skeleton.bones.length > 0) {
			skinned.push(mesh);
		}
	});
	// Each bone's space, scaled from the item's units to the robot's.
	const unitFix = (name: string, frame: Three.Object3D) => {
		const own = pose.inverses.get(name);
		const ratio = own
			? frame.matrixWorld.getMaxScaleOnAxis() * own.getMaxScaleOnAxis()
			: 1;
		return new THREE.Matrix4().makeScale(ratio, ratio, ratio);
	};
	const placed: Three.SkinnedMesh[] = [];
	for (const mesh of skinned) {
		const names = mesh.skeleton.bones.map((bone) => carrier(pose, bone));
		if (names.some((name) => !name)) {
			continue;
		}
		const bones = names.map(
			(name) => pose.bones.get(name as string) as Three.Bone
		);
		const inverses = mesh.skeleton.bones.map((bone, index) => {
			const name = names[index] as string;
			const own = mesh.skeleton.boneInverses[index] as Three.Matrix4;
			if (bone.name === name) {
				return unitFix(name, bone).multiply(own);
			}
			let at: Three.Object3D | null | undefined = bone.parent;
			while (at && at.name !== name) {
				at = at.parent;
			}
			at ??= item.getObjectByName(name);
			if (!at) {
				return unitFix(name, bone).multiply(own);
			}
			return unitFix(name, at).multiply(
				at.matrixWorld.clone().invert().multiply(bone.matrixWorld).multiply(own)
			);
		});
		mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
		mesh.frustumCulled = false;
		mesh.userData[ROBOT_ITEM_MARK] = true;
		placed.push(mesh);
	}
	for (const mesh of placed) {
		robot.add(mesh);
	}
	return placed.length > 0;
}

/**
 * Loads each item (a TF2 model path under models/, such as
 * "player/items/all_class/xms_santa_hat_heavy") and puts it on the robot
 * before its idle starts. An item that fails to load or bind is left off.
 * Answers how many went on.
 */
export async function wearOnRobot(
	THREE: typeof Three,
	load: (url: string) => Promise<{ scene: Three.Object3D }>,
	robot: Three.Object3D,
	models: readonly string[]
): Promise<number> {
	const pose = robotPose(THREE, robot);
	let on = 0;
	await Promise.all(
		models.map(async (model) => {
			try {
				const gltf = await load(`${TF_ASSET_URL}/models/${model}.glb`);
				// The item's own colours; a silhouette is shaded flat later.
				paintItem(THREE, gltf.scene);
				if (bonemerge(THREE, robot, pose, gltf.scene)) {
					on += 1;
				}
			} catch {
				// Left off: the robot still stands.
			}
		})
	);
	return on;
}
