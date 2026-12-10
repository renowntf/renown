// Every head cosmetic of the roster on every robot model its popfiles put
// it on, giants included, built the way the site builds it (robot-real.ts).
// TF2 bonemerges a cosmetic onto the robot by bone name, so every vertex
// that rides bip_head in the cosmetic's own GLB rides the robot's head bone,
// and none rides the model origin (ORIGIN_BONE, where an item lands whose
// bones the robot lacks: a hat left floating where the head is not). How
// close a hat sits over the head: robot-hat.test.ts.

import { describe, expect, test } from "bun:test";
import {
	MVM_ROBOTS,
	type MvmRobotLoadout,
	type MvmRobotPreview,
	robotPreview,
} from "@renown/game-data";
import type { Object3D, SkinnedMesh } from "three";

import { ORIGIN_BONE } from "../tf-stage/dress";
import { drawnMeshes } from "../tf-stage/mesh-gap";
import { skinnedMeshes } from "../tf-stage/tree";
import { loadGlbFile } from "./grip";
import { GLB_TIMEOUT } from "./real-assets";
import { GIANT_HEAD_SCALE } from "./robot";
import {
	build,
	carrierBone,
	type Edit,
	fileOf,
	headBorne,
	markModels,
	SITE,
} from "./robot-real";

/** A cosmetic on a robot model, as one of the roster's loadouts wears it. */
interface Worn {
	cosmetic: string;
	label: string;
	preview: MvmRobotPreview;
}

/** Where a cosmetic's vertices ride. */
interface Riding {
	head: number;
	origin: number;
}

function itemFile(model: string): string | null {
	return fileOf(`${SITE}tf/models/${model}.glb`);
}

/** Every cosmetic (never the weapon in hand) of every loadout of the
 * roster, once per robot model and head scale, whose files are here: the
 * robot in its pose wearing that cosmetic alone. */
function wornCosmetics(): Worn[] {
	const seen = new Set<string>();
	const out: Worn[] = [];
	for (const robot of MVM_ROBOTS) {
		const loadouts: [string, MvmRobotLoadout | null][] = [
			[robot.name, robot.loadout],
			...(robot.loadoutVariants ?? []).map(
				(variant): [string, MvmRobotLoadout] => [
					`${robot.name} on ${variant.missionIds[0]}`,
					variant.loadout,
				]
			),
		];
		for (const [label, loadout] of loadouts) {
			if (!loadout) {
				continue;
			}
			const preview = robotPreview(loadout);
			const robotHere = fileOf(`${SITE}robots/models/${preview.model}.glb`);
			for (const worn of preview.wear) {
				const key = `${preview.model} ${preview.headScale ?? 1} ${worn.model}`;
				if (
					robotHere &&
					!worn.held &&
					!seen.has(key) &&
					itemFile(worn.model)
				) {
					seen.add(key);
					out.push({
						cosmetic: worn.model,
						label,
						preview: { ...preview, wear: [{ model: worn.model }] },
					});
				}
			}
		}
	}
	return out;
}

/** How many vertices of the meshes ride the head, and the model origin. */
function riding(
	meshes: readonly SkinnedMesh[],
	head: Object3D | null
): Riding {
	const out: Riding = { head: 0, origin: 0 };
	for (const mesh of meshes) {
		const { count } = mesh.geometry.getAttribute("position");
		for (let vertex = 0; vertex < count; vertex += 1) {
			if (headBorne(mesh, vertex, head)) {
				out.head += 1;
			}
			if (carrierBone(mesh, vertex)?.name === ORIGIN_BONE) {
				out.origin += 1;
			}
		}
	}
	return out;
}

/** The vertices of a cosmetic's own GLB that ride its bip_head. */
async function ownHead(cosmetic: string): Promise<number> {
	const { scene } = await loadGlbFile(itemFile(cosmetic) as string);
	scene.updateMatrixWorld(true);
	return riding(skinnedMeshes(scene), scene.getObjectByName("bip_head") ?? null)
		.head;
}

/** Where the cosmetic's vertices ride on the robot as the site builds it. */
async function onRobot(worn: Worn, edit: Edit = markModels): Promise<Riding> {
	const made = await build(worn.preview, edit);
	const { head, root } = made.merc;
	const out = riding(
		drawnMeshes(root, (mesh) => mesh.userData.robotItem === worn.cosmetic),
		head
	);
	made.merc.release();
	return out;
}

/** The faults of a head cosmetic (one with vertices on its own bip_head)
 * on its robot; `heads` collects the robot models that wear one. */
async function faultsOf(worn: Worn, heads: Set<string>): Promise<string[]> {
	const own = await ownHead(worn.cosmetic);
	const robot = await onRobot(worn);
	const where = `${worn.label} (${worn.preview.model}): ${worn.cosmetic}`;
	if (own === 0) {
		return [];
	}
	heads.add(worn.preview.model);
	const faults: string[] = [];
	if (robot.head !== own) {
		faults.push(
			`${where}: ${robot.head} of the ${own} vertices on its bip_head ride the robot's head`
		);
	}
	if (robot.origin > 0) {
		faults.push(`${where}: ${robot.origin} vertices ride the model origin`);
	}
	return faults;
}

const WORN = wornCosmetics();

describe("every head cosmetic rides the head bone of every robot that wears it", () => {
	test.skipIf(WORN.length === 0)(
		`${WORN.length} cosmetics on robots whose files are here`,
		async () => {
			const faults: string[] = [];
			const heads = new Set<string>();
			for (const worn of WORN) {
				// biome-ignore lint/performance/noAwaitInLoops: one robot in memory at a time
				faults.push(...(await faultsOf(worn, heads)));
			}
			expect(faults).toEqual([]);
			// Giants wear head cosmetics too: the Giant Deflector Heavy's
			// ushanka or wizard hat, Captain Punch's helmet.
			expect(
				[...heads].filter((model) => GIANT_HEAD_SCALE[model] !== undefined)
			).not.toEqual([]);
		},
		GLB_TIMEOUT * 20
	);
});

describe("the head check catches a cosmetic off the head", () => {
	// Captain Punch's helmet on the giant Heavy.
	const giantHat = WORN.find(
		(worn) =>
			worn.preview.model === "heavy_boss" &&
			worn.cosmetic === "player/items/heavy/trn_heavy_knight"
	);

	test.skipIf(!giantHat)(
		"a giant's hat whose bones the robot lacks rides the model origin",
		async () => {
			const worn = giantHat as Worn;
			const own = await ownHead(worn.cosmetic);
			// Rename the hat's bones, as a model with other bone names would be.
			const robot = await onRobot(worn, (url, scene) => {
				markModels(url, scene);
				scene.traverse((node) => {
					node.name = `unmerged_${node.name}`;
				});
			});
			expect(own).toBeGreaterThan(0);
			expect(robot.head).toBe(0);
			expect(robot.origin).toBeGreaterThan(0);
		},
		GLB_TIMEOUT
	);
});
