// Every robot built the way the site builds it: the real robot GLB, its pose
// file and its item GLBs, through buildRenownRobot (titan.tf's merc-build
// with the robot's unit match) outside the browser. For each robot whose
// files are here (public/, else the converted models of titan.tf's folder):
// - every model of its loadout goes on, and nothing else;
// - the weapon in its hands is in its hands (a palm within GRIP cm of it);
// - every item keeps its true size on the robot: its mesh, as bonemerged,
//   measures what it measures in its own GLB at the robot's scale (SIZE),
//   a hat times the template's "head scale".
// One case per fault: an item left in TF2's inches, a robot model's baked
// weapon left on, an item left off.
//
// Limits, from this check's numbers on 8 Dec 2026: palms sit 0 to 9 cm from
// the held weapon (the Minigun's grip is a hand's length from the barrel's
// nearest vertex; boxing gloves close round the hand); items measure within
// 1% of their size, and 33% over without the unit match.

import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
	MVM_ROBOTS,
	type MvmRobotLoadout,
	type MvmRobotPreview,
	robotById,
	robotPreview,
} from "@renown/game-data";
import {
	type Bone,
	Matrix4,
	type Object3D,
	type SkinnedMesh,
	Vector3,
} from "three";

import { HELD_MARK, ITEM_MARK } from "../tf-stage/dress";
import type { Stances } from "../tf-stage/stance";
import type { TeamSkins } from "../tf-stage/team-skins";
import { eachBone, eachMesh, skinnedMeshes } from "../tf-stage/tree";
import { drawnMeshes, loadGlbFile, NODE_KIT, palm, weaponGap } from "./grip";
import { GLB_TIMEOUT, RENOWN_PUBLIC } from "./real-assets";
import {
	type BuiltRobot,
	buildRenownRobot,
	ROBOT_INCH,
	TF2_INCH,
} from "./robot";

const GRIP = 12;
const SIZE = 0.03;
const SITE = "/assets/renown/";
const TF_ASSETS = process.env.TF_ASSETS ?? "E:\\party-tf\\assets";
/** The item models' folder under the site's assets. */
const TF_FOLDER = /^tf\//;

/** A file the site serves, from public/, else titan.tf's converted set. */
function fileOf(url: string): string | null {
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

type Edit = (url: string, scene: Object3D) => void;

async function build(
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

/** Every loadout of the roster, each once, whose files are all here. */
function loadouts(): { label: string; preview: MvmRobotPreview }[] {
	const seen = new Set<string>();
	const out: { label: string; preview: MvmRobotPreview }[] = [];
	for (const robot of MVM_ROBOTS) {
		const all: [string, MvmRobotLoadout | null][] = [
			[robot.name, robot.loadout],
			...(robot.loadoutVariants ?? []).map(
				(variant): [string, MvmRobotLoadout] => [
					`${robot.name} on ${variant.missionIds[0]}`,
					variant.loadout,
				]
			),
		];
		for (const [label, loadout] of all) {
			if (!loadout) {
				continue;
			}
			const preview = robotPreview(loadout);
			const key = JSON.stringify(preview);
			const here =
				fileOf(`${SITE}robots/models/${preview.model}.glb`) &&
				preview.wear.every((worn) =>
					fileOf(`${SITE}tf/models/${worn.model}.glb`)
				);
			if (here && !seen.has(key)) {
				seen.add(key);
				out.push({ label, preview });
			}
		}
	}
	return out;
}

/** The summed edge length of a mesh's triangles as drawn now, in metres. */
function edgeLength(mesh: SkinnedMesh): number {
	mesh.skeleton.update();
	const index = mesh.geometry.getIndex();
	const count = index
		? index.count
		: mesh.geometry.getAttribute("position").count;
	const corner = (at: number) =>
		mesh
			.getVertexPosition(index ? index.getX(at) : at, new Vector3())
			.applyMatrix4(mesh.matrixWorld);
	let sum = 0;
	for (let at = 0; at + 2 < count; at += 3) {
		const [a, b, c] = [corner(at), corner(at + 1), corner(at + 2)];
		sum += a.distanceTo(b) + b.distanceTo(c) + c.distanceTo(a);
	}
	return sum;
}

/** An item GLB's meshes at their own bind pose: their size in TF2's world. */
async function ownSize(model: string): Promise<number> {
	const file = fileOf(`${SITE}tf/models/${model}.glb`) as string;
	const gltf = await loadGlbFile(file);
	gltf.scene.updateMatrixWorld(true);
	return skinnedMeshes(gltf.scene).reduce(
		(sum, mesh) => sum + edgeLength(mesh),
		0
	);
}

/** The scale of the bones the meshes' vertices ride, by their skin
 * weights, against the robot's own: 1 but on a scaled bone. */
function carrierScale(root: Object3D, meshes: readonly SkinnedMesh[]): number {
	root.updateMatrixWorld(true);
	const own = root.matrixWorld.getMaxScaleOnAxis();
	let sum = 0;
	let count = 0;
	for (const mesh of meshes) {
		const { bones } = mesh.skeleton;
		const index = mesh.geometry.getAttribute("skinIndex");
		const weight = mesh.geometry.getAttribute("skinWeight");
		for (let vertex = 0; vertex < index.count; vertex += 1) {
			for (let k = 0; k < 4; k += 1) {
				const bone = bones[index.getComponent(vertex, k)];
				const share = weight.getComponent(vertex, k);
				if (bone && share > 0) {
					sum += (share * bone.matrixWorld.getMaxScaleOnAxis()) / own;
				}
			}
			count += 1;
		}
	}
	return count > 0 ? sum / count : 1;
}

/** Every fault of one built robot. */
async function faultsOf(
	preview: MvmRobotPreview,
	made: BuiltRobot
): Promise<string[]> {
	const faults: string[] = [];
	const { merc, worn } = made;
	const want = preview.wear.map((item) => item.model);
	const missing = want.filter((model) => !worn.has(model));
	if (missing.length > 0) {
		faults.push(`left off ${missing.join(", ")}`);
	}
	const items = drawnMeshes(merc.root, (mesh) =>
		Boolean(mesh.userData[ITEM_MARK])
	);
	if (want.length > 0 && items.length === 0) {
		faults.push("wears nothing");
	}
	const baked = drawnMeshes(
		merc.root,
		(mesh) =>
			!mesh.userData[ITEM_MARK] &&
			[mesh.material]
				.flat()
				.some((material) => material.name.startsWith("models/weapons/"))
	);
	if (baked.length > 0) {
		faults.push("still holds the weapon its model was built with");
	}
	const held = preview.wear.find((item) => item.held);
	if (held && items.some((mesh) => mesh.userData[HELD_MARK])) {
		const gap = Math.min(
			weaponGap(merc.root, palm(merc.root, "L"), HELD_MARK),
			weaponGap(merc.root, palm(merc.root, "R"), HELD_MARK)
		);
		if (gap > GRIP) {
			faults.push(`${held.model} is ${gap.toFixed(1)} cm from its hands`);
		}
	}
	const sizes = await Promise.all(want.map(ownSize));
	want.forEach((model, at) => {
		const placed = items.filter((mesh) => mesh.userData.robotItem === model);
		if (placed.length === 0) {
			return;
		}
		// The bones it rides may be scaled (TF2's "head scale" scales the
		// head bone, and a hat with it).
		const scale = (ROBOT_INCH / TF2_INCH) * carrierScale(merc.root, placed);
		const size =
			placed.reduce((sum, mesh) => sum + edgeLength(mesh), 0) /
			((sizes[at] ?? 0) * scale);
		if (Math.abs(size - 1) > SIZE) {
			faults.push(`${model} drawn at ${(size * 100).toFixed(0)}% of its size`);
		}
	});
	return faults;
}

/** Marks each item mesh with its model as it loads, so the check can find
 * it on the robot. */
const markModels: Edit = (url, scene) => {
	const model = url.slice(`${SITE}tf/models/`.length, -".glb".length);
	scene.traverse((node) => {
		node.userData.robotItem = model;
	});
};

const ALL = loadouts();

describe("every robot built by the stage wears its loadout at its size", () => {
	test.skipIf(ALL.length === 0)(
		`${ALL.length} robot loadouts whose files are here`,
		async () => {
			const faults: string[] = [];
			// One robot at a time, released before the next: the whole roster
			// built at once would hold every model in memory.
			for (const { label, preview } of ALL) {
				// biome-ignore lint/performance/noAwaitInLoops: one robot in memory at a time
				const made = await build(preview, markModels);
				for (const fault of await faultsOf(preview, made)) {
					faults.push(`${label}: ${fault}`);
				}
				made.merc.release();
			}
			expect(faults).toEqual([]);
		},
		GLB_TIMEOUT * 10
	);
});

/** The robot the fault cases are built on: the Giant Demoknight (a held
 * weapon, a shield and hats) where all its files are here, else the first
 * robot here that holds a weapon and wears something more. */
function faultCase(): MvmRobotPreview | null {
	const knight = robotById("giant-demoknight")?.loadout;
	const key = knight ? JSON.stringify(robotPreview(knight)) : "";
	const entry =
		ALL.find((each) => JSON.stringify(each.preview) === key) ??
		ALL.find(
			(each) =>
				each.preview.wear.length > 1 &&
				each.preview.wear.some((worn) => worn.held)
		);
	return entry?.preview ?? null;
}

describe("the build check catches each kind of fault", () => {
	const preview = faultCase();
	const here = preview !== null;

	test.skipIf(!here)(
		"an item left in TF2's inches is drawn a third too big",
		async () => {
			const loadout = preview as MvmRobotPreview;
			// Undo the unit match as each item loads: scale it back up.
			const ratio = TF2_INCH / ROBOT_INCH;
			const made = await build(loadout, (url, scene) => {
				markModels(url, scene);
				const inverses = new Set(
					skinnedMeshes(scene).flatMap((mesh) => mesh.skeleton.boneInverses)
				);
				for (const inverse of inverses) {
					inverse.premultiply(new Matrix4().makeScale(ratio, ratio, ratio));
				}
			});
			const faults = (await faultsOf(loadout, made)).join("\n");
			made.merc.release();
			expect(faults).toContain("% of its size");
		},
		GLB_TIMEOUT
	);

	test.skipIf(!here)(
		"the weapon its model was built with, left in its hands",
		async () => {
			const loadout = preview as MvmRobotPreview;
			const made = await build(loadout, markModels);
			const own = await loadGlbFile(
				fileOf(`${SITE}robots/models/${loadout.model}.glb`) as string
			);
			const baked: Object3D[] = [];
			eachMesh(own.scene, (mesh) => {
				if (
					[mesh.material]
						.flat()
						.every((material) => material.name.startsWith("models/weapons/"))
				) {
					baked.push(mesh);
				}
			});
			made.merc.root.add(...baked);
			const faults = (await faultsOf(loadout, made)).join("\n");
			made.merc.release();
			expect(faults).toContain(
				"still holds the weapon its model was built with"
			);
		},
		GLB_TIMEOUT
	);

	test.skipIf(!here)(
		"an item that never went on",
		async () => {
			const loadout = preview as MvmRobotPreview;
			const made = await build(loadout, markModels);
			const first = loadout.wear[0]?.model ?? "";
			const worn = new Set(made.worn);
			worn.delete(first);
			const faults = (await faultsOf(loadout, { merc: made.merc, worn })).join(
				"\n"
			);
			made.merc.release();
			expect(first).not.toBe("");
			expect(faults).toContain(`left off ${first}`);
		},
		GLB_TIMEOUT
	);
});

describe("the robot GLBs' unit", () => {
	/** Each bone's length (to its parent) in a model's world, by name. */
	async function boneLengths(file: string): Promise<Map<string, number>> {
		const { scene } = await loadGlbFile(file);
		scene.updateMatrixWorld(true);
		const out = new Map<string, number>();
		eachBone(scene, (bone) => {
			const { parent } = bone;
			if (parent && (parent as Partial<Bone>).isBone) {
				const here = bone.getWorldPosition(new Vector3());
				out.set(
					bone.name,
					here.distanceTo(parent.getWorldPosition(new Vector3()))
				);
			}
		});
		return out;
	}

	test(
		"every robot GLB is its class's skeleton at ROBOT_INCH",
		async () => {
			// Each robot model with its class's model.
			const models = new Map(
				MVM_ROBOTS.flatMap((robot) =>
					robot.loadout
						? [[robot.loadout.model, (robot.className ?? "").toLowerCase()]]
						: []
				)
			);
			const off = await Promise.all(
				[...models].map(async ([model, cls]) => {
					const classFile = join(RENOWN_PUBLIC, "models", `${cls}.glb`);
					const robotFile = fileOf(`${SITE}robots/models/${model}.glb`);
					if (!(existsSync(classFile) && robotFile)) {
						return `${model}: no ${cls}.glb or robot GLB to measure`;
					}
					const [own, theirs] = await Promise.all([
						boneLengths(robotFile),
						boneLengths(classFile),
					]);
					const ratios = [...own]
						.filter(
							([name, length]) =>
								length > 1e-4 && (theirs.get(name) ?? 0) > 1e-4
						)
						.map(([name, length]) => length / (theirs.get(name) as number))
						.sort((a, b) => a - b);
					const median = ratios[Math.floor(ratios.length / 2)];
					return median !== undefined &&
						Math.abs(median - ROBOT_INCH / TF2_INCH) <= 0.005
						? null
						: `${model}: ${median ?? "no shared bones"}`;
				})
			);
			expect(off.filter(Boolean)).toEqual([]);
		},
		GLB_TIMEOUT
	);
});
