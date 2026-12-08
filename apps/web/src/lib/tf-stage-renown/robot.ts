// One Mann vs. Machine robot built by titan.tf's stage (lib/tf-stage
// merc-build), as a merc is: the robot model cloned, its popfile loadout
// (robotPreview in @renown/game-data) bonemerged on by the stage's putOn, in
// the BLU skin robots always wear, stood in the stand pose of the weapon in
// its hands from the robot model's own sequences (stance.ts applyStance on
// stances/robots/<model>.json), breathing.
//
// Two things are the robot's own and live here, never in the stage:
// - A robot GLB is built holding its class's stock primary, baked in. That
//   mesh comes off: the loadout's own weapon goes in its hands.
// - A robot GLB is built at 0.75 the class models' size (ROBOT_INCH), its
//   bones in that unit, while an item GLB's bones are in TF2's inches under
//   a 0.0254 root. Each item is matched to the robot's unit as it loads
//   (matchItemUnit), so the stage bonemerges it at its true size.

import type { MvmRobotPreview } from "@renown/game-data";
import type * as Three from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

import { fetchJsonOnce, itemModelUrl } from "../tf-stage/assets";
import type { StageItem } from "../tf-stage/dress";
import type { StageKit } from "../tf-stage/kit";
import { type BuiltMerc, buildMerc } from "../tf-stage/merc-build";
import type { Stances } from "../tf-stage/stance";
import type { TeamSkins } from "../tf-stage/team-skins";
import {
	disposeTree,
	eachMesh,
	materialsOf,
	skinnedMeshes,
} from "../tf-stage/tree";
import { TF_ASSET_URL } from "./catalog";

/** The robot models, robots/models/<model>.glb. */
export const ROBOT_MODEL_URL = "/assets/renown/robots/models";
/** The robots' stand poses, one file per robot model
 * (tools/tf-loadout/robot_stances.py). */
export const ROBOT_STANCE_URL = "/assets/renown/stances/robots";

/** The materials of the weapon a robot GLB was built holding. */
const BAKED_WEAPON_MATERIALS = "models/weapons/";
/** The bone TF2's "head scale" scales. */
const HEAD_BONE = "bip_head";
/** The pose a robot that holds nothing stands in: its model's own clip. */
const NO_POSE = "idle";

export function robotModelUrl(model: string): string {
	return `${ROBOT_MODEL_URL}/${model}.glb`;
}

export function robotStanceUrl(model: string): string {
	return `${ROBOT_STANCE_URL}/${model}.json`;
}

/** What the stage is given for a robot: everything it draws comes from the
 * preview, so the check (robot-stage-check) reads this same answer. */
export interface RobotStageInput {
	/** The items putOn bonemerges, the weapon in its hands first. */
	items: StageItem[];
	modelUrl: string;
	/** The stand pose (the held weapon's anim slot), or the model's clip. */
	pose: string;
	/** Its pose file; none when it holds nothing. */
	stanceUrl: string | null;
	team: "blu";
}

export function robotStageInput(preview: MvmRobotPreview): RobotStageInput {
	return {
		items: preview.wear.map((worn) => ({
			...(worn.held ? { held: true } : {}),
			model: worn.model,
			...(worn.paint === undefined ? {} : { paint: worn.paint }),
		})),
		modelUrl: robotModelUrl(preview.model),
		pose: preview.pose ?? NO_POSE,
		stanceUrl: preview.pose ? robotStanceUrl(preview.model) : null,
		team: preview.skin,
	};
}

/** One TF2 inch in the class and item GLBs: metres. */
export const TF2_INCH = 0.0254;
/** One TF2 inch in the robot GLBs (robots/models), which are built at 0.75
 * the class models' size: tools/tf-loadout/robot_stances.py measures it on
 * each robot GLB against its bot model, and robot-unit.test.ts holds every
 * robot GLB's skeleton to it against its class's. */
export const ROBOT_INCH = 0.75 * TF2_INCH;

/** The world scale of a model's skeleton: its first skinned mesh's first
 * bone, under the model's own root. */
export function boneUnit(root: Three.Object3D): number {
	root.updateMatrixWorld(true);
	const bone = skinnedMeshes(root)[0]?.skeleton.bones[0];
	return bone ? bone.matrixWorld.getMaxScaleOnAxis() : 1;
}

/** How many of a model's bone units make one TF2 inch, given an inch's
 * length in its world. */
export function bonesPerInch(root: Three.Object3D, inch: number): number {
	return inch / boneUnit(root);
}

/**
 * Re-expresses an item in a skeleton's unit, for the stage's bonemerge: by
 * the ratio of the skeleton's bone units per inch to the item's, every
 * node's offset is scaled and every bind inverse takes the scale in. A
 * vertex then sits on the skeleton's bone as far off it as TF2 puts it.
 * Nothing changes when the units match (a class model and its items).
 */
export function matchItemUnit(item: Three.Object3D, skeletonPerInch: number) {
	const ratio = skeletonPerInch / bonesPerInch(item, TF2_INCH);
	if (Math.abs(ratio - 1) < 1e-6) {
		return;
	}
	item.traverse((node) => {
		if (node !== item) {
			node.position.multiplyScalar(ratio);
		}
	});
	// A skin's inverses can be shared by its meshes: scale each once.
	const inverses = new Set<Three.Matrix4>();
	for (const mesh of skinnedMeshes(item)) {
		for (const inverse of mesh.skeleton.boneInverses) {
			inverses.add(inverse);
		}
	}
	for (const inverse of inverses) {
		inverse.premultiply(inverse.clone().makeScale(ratio, ratio, ratio));
	}
	item.updateMatrixWorld(true);
}

/** Takes the weapon a robot GLB was built holding off the loaded model
 * (before the stage clones it), and frees it. */
export function dropBakedWeapon(THREE: typeof Three, model: Three.Object3D) {
	const baked: Three.Mesh[] = [];
	eachMesh(model, (mesh) => {
		const own = materialsOf(mesh);
		if (
			own.length > 0 &&
			own.every((material) =>
				material.name.toLowerCase().startsWith(BAKED_WEAPON_MATERIALS)
			)
		) {
			baked.push(mesh);
		}
	});
	for (const mesh of baked) {
		mesh.removeFromParent();
		disposeTree(THREE, mesh);
	}
}

export interface RenownRobotInput {
	/** The robot model as loaded; the robot is a clone of it. */
	gltf: GLTF;
	kit: StageKit;
	/** Loads one item model. */
	load: (url: string) => Promise<GLTF>;
	preview: MvmRobotPreview;
	reducedMotion: boolean;
	/** The page's team skins; the robot wears BLU's. */
	skins: TeamSkins;
	/** Reads a pose file; the page's fetch when not set. */
	stances?: (url: string) => Promise<Stances>;
}

export interface BuiltRobot {
	/** The robot, built by the stage. */
	merc: BuiltMerc;
	/** The item models that loaded (a model that fails is left off). */
	worn: ReadonlySet<string>;
}

/**
 * Builds the robot. Without its pose file (or a pose for the held weapon's
 * slot) the stage plays the model's own clip with the weapon put away, never
 * a weapon held in another slot's pose. An item that fails to load is left
 * off and missing from `worn`.
 */
export async function buildRenownRobot({
	gltf,
	kit,
	load,
	preview,
	reducedMotion,
	skins,
	stances: readStances = fetchJsonOnce<Stances>,
}: RenownRobotInput): Promise<BuiltRobot> {
	const { THREE } = kit;
	const input = robotStageInput(preview);
	dropBakedWeapon(THREE, gltf.scene);
	if (preview.headScale !== undefined) {
		gltf.scene.getObjectByName(HEAD_BONE)?.scale.setScalar(preview.headScale);
	}
	const perInch = bonesPerInch(gltf.scene, ROBOT_INCH);
	const worn = new Set<string>();
	const urls = new Map(
		input.items.map((item) => [
			itemModelUrl(TF_ASSET_URL, item.model),
			item.model,
		])
	);
	const [stances, skin] = await Promise.all([
		input.stanceUrl
			? readStances(input.stanceUrl).catch(() => null)
			: Promise.resolve(null),
		skins.skin(input.team),
	]);
	const merc = await buildMerc({
		base: TF_ASSET_URL,
		gltf,
		items: input.items,
		kit,
		load: async (url) => {
			const item = await load(url);
			matchItemUnit(item.scene, perInch);
			const model = urls.get(url);
			if (model) {
				worn.add(model);
			}
			return item;
		},
		pose: input.pose,
		reducedMotion,
		skin,
		stances,
	});
	return { merc, worn };
}
