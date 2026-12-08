// How well a merc's hands meet the weapon he holds, measured on the real
// GLBs outside the browser: the class model and the weapon are loaded with
// three's GLTFLoader (their textures left out, which only the browser can
// decode), built by titan.tf's stage (merc-build: bonemerge by bone name,
// the held slot's stand pose) and measured in world space.
//
// Node only: the hand grip test and tools/tf-stage-grip.ts use it.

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
import type { StageKit } from "../tf-stage/kit";
import type { BuiltMerc, buildMerc } from "../tf-stage/merc-build";
import type { Stances } from "../tf-stage/stance";

/** The kit merc-build needs: three.js and SkeletonUtils' clone. */
export const NODE_KIT = { cloneSkinned: clone, THREE } as unknown as StageKit;

const GLB_MAGIC = 0x46_54_6c_67;
const GLB_FILE = /\.glb$/;
const JSON_CHUNK = 0x4e_4f_53_4a;
const TEXTURE_SLOTS = [
	"normalTexture",
	"emissiveTexture",
	"occlusionTexture",
] as const;

interface GlbJson {
	extensionsRequired?: string[];
	extensionsUsed?: string[];
	images?: unknown;
	materials?: Record<string, unknown>[];
	samplers?: unknown;
	textures?: unknown;
}

/** A GLB with its images and texture links taken out: the geometry, the
 * skins and the bones are left exactly as they are. */
export function withoutTextures(bytes: Uint8Array): ArrayBuffer {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const jsonLength = view.getUint32(12, true);
	const json = JSON.parse(
		new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength))
	) as GlbJson;
	json.images = undefined;
	json.textures = undefined;
	json.samplers = undefined;
	for (const material of json.materials ?? []) {
		const pbr = (material.pbrMetallicRoughness ?? {}) as Record<
			string,
			unknown
		>;
		pbr.baseColorTexture = undefined;
		pbr.metallicRoughnessTexture = undefined;
		for (const slot of TEXTURE_SLOTS) {
			material[slot] = undefined;
		}
	}
	const webp = (name: string) => name !== "EXT_texture_webp";
	json.extensionsUsed = json.extensionsUsed?.filter(webp);
	json.extensionsRequired = json.extensionsRequired?.filter(webp);
	const text = new TextEncoder().encode(JSON.stringify(json));
	const padded = Math.ceil(text.length / 4) * 4;
	const rest = bytes.subarray(20 + jsonLength);
	const out = new Uint8Array(20 + padded + rest.length);
	const outView = new DataView(out.buffer);
	outView.setUint32(0, GLB_MAGIC, true);
	outView.setUint32(4, 2, true);
	outView.setUint32(8, out.length, true);
	outView.setUint32(12, padded, true);
	outView.setUint32(16, JSON_CHUNK, true);
	out.fill(0x20, 20, 20 + padded);
	out.set(text, 20);
	out.set(rest, 20 + padded);
	return out.buffer;
}

let loader: Promise<GLTFLoader> | null = null;

/** Loads a GLB file from disk, textures left out. */
export async function loadGlbFile(path: string): Promise<GLTF> {
	loader ??= MeshoptDecoder.ready.then(() =>
		new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
	);
	const ready = await loader;
	return ready.parseAsync(withoutTextures(readFileSync(path)), "");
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

/** The palm: the hand bone and its four finger roots, averaged. */
export function palm(merc: THREE.Object3D, side: "L" | "R"): THREE.Vector3 {
	const sum = new THREE.Vector3();
	let count = 0;
	for (const part of ["hand", "index_0", "middle_0", "ring_0", "pinky_0"]) {
		const bone = merc.getObjectByName(`bip_${part}_${side}`);
		if (bone) {
			sum.add(bone.getWorldPosition(new THREE.Vector3()));
			count += 1;
		}
	}
	return sum.divideScalar(Math.max(count, 1));
}

/** The skinned meshes of the merc, as drawn now, that `keep` picks. */
export function drawnMeshes(
	merc: THREE.Object3D,
	keep: (mesh: THREE.SkinnedMesh) => boolean
): THREE.SkinnedMesh[] {
	const out: THREE.SkinnedMesh[] = [];
	merc.updateMatrixWorld(true);
	merc.traverse((child) => {
		const mesh = child as THREE.SkinnedMesh;
		if (mesh.isSkinnedMesh && mesh.visible && keep(mesh)) {
			mesh.skeleton.update();
			out.push(mesh);
		}
	});
	return out;
}

/** The nearest vertex of these meshes, as drawn now, to a point: in cm (the
 * models are in metres). Infinity when there is none. */
export function nearestGap(
	meshes: readonly THREE.SkinnedMesh[],
	to: THREE.Vector3
): number {
	let best = Number.POSITIVE_INFINITY;
	const at = new THREE.Vector3();
	for (const mesh of meshes) {
		const { count } = mesh.geometry.getAttribute("position");
		for (let index = 0; index < count; index += 1) {
			mesh.getVertexPosition(index, at).applyMatrix4(mesh.matrixWorld);
			best = Math.min(best, at.distanceTo(to));
		}
	}
	return best * 100;
}

/** The nearest vertex of the held weapon, as drawn now, to a point, in cm.
 * Infinity when no weapon is drawn. */
export function weaponGap(
	merc: THREE.Object3D,
	to: THREE.Vector3,
	heldMark: string
): number {
	return nearestGap(
		drawnMeshes(merc, (mesh) => Boolean(mesh.userData[heldMark])),
		to
	);
}

export interface Grip {
	/** Left palm to the weapon, cm. */
	left: number;
	/** Right palm to the weapon, cm. */
	right: number;
}

/** Changes an item model as it loads (by its model path), before it goes
 * on: how a check shows that it catches a fault. */
export type EditModel = (model: string, gltf: GLTF) => void;

/** The merc of a class wearing these items in a stand pose, built by a
 * merc-build module (the vendored one, or hype's own). */
export async function dressMerc(
	build: typeof buildMerc,
	assets: GripAssets,
	cls: string,
	items: readonly StageItem[],
	pose: string,
	edit?: EditModel
): Promise<BuiltMerc> {
	const stances = JSON.parse(
		readFileSync(join(assets.stances, `${cls}.json`), "utf8")
	) as Stances;
	const prefix = "/grip/models/";
	return build({
		base: "/grip",
		gltf: await loadGlbFile(join(assets.classes, `${cls}.glb`)),
		items,
		kit: NODE_KIT,
		load: async (url) => {
			const file = url.slice(prefix.length);
			const gltf = await loadGlbFile(join(assets.models, file));
			edit?.(file.replace(GLB_FILE, ""), gltf);
			return gltf;
		},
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

/** How far each palm is from the weapon he holds. */
export function gripOf(merc: BuiltMerc, heldMark: string): Grip {
	return {
		left: weaponGap(merc.root, palm(merc.root, "L"), heldMark),
		right: weaponGap(merc.root, palm(merc.root, "R"), heldMark),
	};
}
