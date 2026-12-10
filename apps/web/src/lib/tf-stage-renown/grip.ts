// The real GLBs on disk, built into mercs outside the browser: the class
// model and the items are read from disk and parsed with three's GLTFLoader
// (their textures left out, which only the browser can decode: titan.tf's
// glb-bytes), then built by titan.tf's stage (merc-build: bonemerge by bone
// name, the held slot's stand pose). The measuring (palms to the weapon,
// items to TF2's bonemerge) is the stage's own: mesh-gap and worn-fit.
//
// Node only: the hand grip test, the worn check and tools/tf-stage-grip.ts
// use it.

import { readFileSync } from "node:fs";
import { join } from "node:path";

// biome-ignore lint/performance/noNamespaceImport: merc-build's kit is the three.js namespace itself, as the browser's kit is
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {
	type GLTF,
	GLTFLoader,
} from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";

import type { StageItem } from "../tf-stage/dress";
import { parseGlb } from "../tf-stage/glb-bytes";
import type { StageKit } from "../tf-stage/kit";
import type { BuiltMerc, buildMerc } from "../tf-stage/merc-build";
import { type Grip, gripOf } from "../tf-stage/mesh-gap";
import type { Stances } from "../tf-stage/stance";

/** What merc-build and parseGlb need of three.js, outside a browser. */
export const NODE_KIT = {
	cloneSkinned: clone,
	GLTFLoader,
	MeshoptDecoder,
	THREE,
} as unknown as StageKit;

/** Loads a GLB file from disk, textures left out. */
export function loadGlbFile(path: string): Promise<GLTF> {
	return parseGlb(NODE_KIT, readFileSync(path));
}

/** Where a class's files are on disk. */
export interface GripAssets {
	/** The class model: <dir>/<class>.glb. */
	classes: string;
	/** Item models: <dir>/<model path>.glb. */
	models: string;
	/** Stand poses: <dir>/<class>.json. */
	stances: string;
}

/** The merc of a class wearing these items in a stand pose, built by a
 * merc-build module (the vendored one, or hype's own). `classGltf` is the
 * class model already loaded, for a check that builds him many times
 * (merc-build dresses a clone of it). */
export async function dressMerc(
	build: typeof buildMerc,
	assets: GripAssets,
	cls: string,
	items: readonly StageItem[],
	pose: string,
	classGltf?: GLTF
): Promise<BuiltMerc> {
	const stances = JSON.parse(
		readFileSync(join(assets.stances, `${cls}.json`), "utf8")
	) as Stances;
	const prefix = "/grip/models/";
	return build({
		base: "/grip",
		gltf: classGltf ?? (await loadGlbFile(join(assets.classes, `${cls}.glb`))),
		items,
		kit: NODE_KIT,
		load: (url) => loadGlbFile(join(assets.models, url.slice(prefix.length))),
		pose,
		reducedMotion: true,
		skin: null,
		stances,
	});
}

/** The merc of a class holding one weapon model in a slot's stand pose. */
export function holdWeapon(
	build: typeof buildMerc,
	assets: GripAssets,
	cls: string,
	item: StageItem,
	pose: string
): Promise<BuiltMerc> {
	return dressMerc(build, assets, cls, [item], pose);
}

/** How far each palm is from the weapon he holds (mesh-gap's gripOf). */
export function gripOfMerc(merc: BuiltMerc, heldMark: string): Grip {
	return gripOf(THREE, merc.root, heldMark);
}
