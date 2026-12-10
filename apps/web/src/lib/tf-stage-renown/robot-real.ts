// A robot built the way the site builds it, outside the browser, for the
// checks that measure it (robot-build.test.ts, robot-hat.test.ts,
// robot-head-items.test.ts): the real robot GLB, its pose file and its item
// GLBs, read from public/, else the converted models of titan.tf's folder
// (TF_ASSETS). Node only.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { MvmRobotPreview } from "@renown/game-data";
import type { Object3D, SkinnedMesh } from "three";

import type { Stances } from "../tf-stage/stance";
import type { TeamSkins } from "../tf-stage/team-skins";
import { findUp } from "../tf-stage/tree";
import { loadGlbFile, NODE_KIT } from "./grip";
import { RENOWN_PUBLIC } from "./real-assets";
import { type BuiltRobot, buildRenownRobot } from "./robot";

export const SITE = "/assets/renown/";
const TF_ASSETS = process.env.TF_ASSETS ?? "E:\\party-tf\\assets";
/** The item models' folder under the site's assets. */
const TF_FOLDER = /^tf\//;

/** A file the site serves, from public/, else titan.tf's converted set. */
export function fileOf(url: string): string | null {
	const path = url.slice(SITE.length);
	const local = join(RENOWN_PUBLIC, path);
	if (existsSync(local)) {
		return local;
	}
	const converted = join(TF_ASSETS, path.replace(TF_FOLDER, ""));
	return existsSync(converted) ? converted : null;
}

/** Skins need the browser's texture loader: the check builds in the RED
 * look, which changes no shape. */
const NO_SKINS: TeamSkins = {
	dispose: () => undefined,
	has: () => Promise.resolve(true),
	skin: () => Promise.resolve(null),
};

export type Edit = (url: string, scene: Object3D) => void;

export async function build(
	preview: MvmRobotPreview,
	edit?: Edit
): Promise<BuiltRobot> {
	const robotFile = fileOf(`${SITE}robots/models/${preview.model}.glb`);
	if (!robotFile) {
		throw new Error(`no robot model ${preview.model}`);
	}
	return buildRenownRobot({
		gltf: await loadGlbFile(robotFile),
		kit: NODE_KIT,
		load: async (url) => {
			const file = fileOf(url);
			if (!file) {
				throw new Error(`no ${url}`);
			}
			const gltf = await loadGlbFile(file);
			edit?.(url, gltf.scene);
			return gltf;
		},
		preview,
		reducedMotion: true,
		skins: NO_SKINS,
		stances: (url) => {
			const file = fileOf(url);
			return file
				? Promise.resolve(JSON.parse(readFileSync(file, "utf8")) as Stances)
				: Promise.reject(new Error(`no ${url}`));
		},
	});
}

/** Marks each item mesh with its model as it loads, so the check can find
 * it on the robot. */
export const markModels: Edit = (url, scene) => {
	const model = url.slice(`${SITE}tf/models/`.length, -".glb".length);
	scene.traverse((node) => {
		node.userData.robotItem = model;
	});
};

/** Whether a bone is the head or rides it. */
export function onHead(
	bone: Object3D | undefined,
	head: Object3D | null
): boolean {
	return Boolean(bone && head && findUp(bone, (at) => at === head));
}

/** The bone that carries a vertex: the bone of its largest skin weight. */
export function carrierBone(
	mesh: SkinnedMesh,
	vertex: number
): Object3D | undefined {
	const index = mesh.geometry.getAttribute("skinIndex");
	const weight = mesh.geometry.getAttribute("skinWeight");
	let most = 0;
	for (let k = 1; k < 4; k += 1) {
		if (weight.getComponent(vertex, k) > weight.getComponent(vertex, most)) {
			most = k;
		}
	}
	return mesh.skeleton.bones[index.getComponent(vertex, most)];
}

/** Whether a vertex rides the head: the bone of its largest weight. */
export function headBorne(
	mesh: SkinnedMesh,
	vertex: number,
	head: Object3D | null
): boolean {
	return onHead(carrierBone(mesh, vertex), head);
}
