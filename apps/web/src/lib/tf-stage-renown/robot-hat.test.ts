// The season's hat (boss-hat.ts) on every robot, built the way the site
// builds it (robot-real.ts): TF2 bonemerges a hat onto bip_head, so it sits
// on the head of every robot, no higher than FLOAT over it, and on a giant
// as on its class robot, shrunk with the giant's smaller head
// (GIANT_HEAD_SCALE, held to the robot GLBs here).
//
// Limits, from this check's numbers on 10 Dec 2026: left at the class
// head's size a giant's hat floated 0.5 to 3 inches over its head.

import { describe, expect, test } from "bun:test";
import {
	MVM_ROBOTS,
	type MvmRobotPreview,
	robotPreview,
} from "@renown/game-data";
import { Matrix4, Vector3 } from "three";

import { bossHat, previewWithHat } from "../../components/community/boss-hat";
import { ITEM_MARK } from "../tf-stage/dress";
import { drawnMeshes, eachDrawnVertex } from "../tf-stage/mesh-gap";
import { loadGlbFile } from "./grip";
import { GLB_TIMEOUT } from "./real-assets";
import { type BuiltRobot, GIANT_HEAD_SCALE, ROBOT_INCH } from "./robot";
import { build, fileOf, headBorne, markModels, SITE } from "./robot-real";

/** The most a hat may float over its head, in inches. */
const FLOAT = 0.25;
/** How far a giant's hat may sit from where its class robot's sits, in the
 * class head's inches. */
const GIANT_FIT = 0.3;

/** Each robot model of the roster once (and once per head scale) in the
 * season's hat, whose files are here: the robot in its pose, the hat its
 * only item. */
function hatted(): { hat: readonly string[]; preview: MvmRobotPreview }[] {
	const seen = new Set<string>();
	const out: { hat: readonly string[]; preview: MvmRobotPreview }[] = [];
	for (const robot of MVM_ROBOTS) {
		const hat = bossHat(robot, true);
		const { loadout } = robot;
		if (!(hat && loadout)) {
			continue;
		}
		const preview = previewWithHat(robotPreview(loadout), loadout, hat);
		const key = `${preview.model} ${preview.headScale ?? 1}`;
		const here =
			fileOf(`${SITE}robots/models/${preview.model}.glb`) &&
			hat.models.every((model) => fileOf(`${SITE}tf/models/${model}.glb`));
		if (here && !seen.has(key)) {
			seen.add(key);
			out.push({
				hat: hat.models,
				preview: { ...preview, wear: hat.models.map((model) => ({ model })) },
			});
		}
	}
	return out;
}

/**
 * How far a robot's hat floats over its head, in inches over `unit`: in the
 * head bone's space, along the way the hat sits from it, in columns one unit
 * wide, the least of the hat's lowest vertex less the head's highest where
 * both are. Under 0 where it comes down over the head, as a hat does. In a
 * giant's head scale as the unit, its hat measures as on its class robot.
 */
function hatGap(made: BuiltRobot, hat: readonly string[], unit = 1): number {
	const { head, root } = made.merc;
	const worn = drawnMeshes(root, (mesh) =>
		hat.includes(mesh.userData.robotItem as string)
	);
	const own = drawnMeshes(root, (mesh) => !mesh.userData[ITEM_MARK]);
	if (!head || worn.length === 0) {
		return Number.POSITIVE_INFINITY;
	}
	const toHead = head.matrixWorld.clone().invert();
	const inches =
		head.matrixWorld.getMaxScaleOnAxis() /
		(ROBOT_INCH * root.matrixWorld.getMaxScaleOnAxis() * unit);
	const at = new Vector3();
	const hatPoints: Vector3[] = [];
	eachDrawnVertex(worn, at, (point) => {
		hatPoints.push(point.clone().applyMatrix4(toHead).multiplyScalar(inches));
	});
	const headPoints: Vector3[] = [];
	eachDrawnVertex(own, at, (point, mesh, vertex) => {
		if (headBorne(mesh, vertex, head)) {
			headPoints.push(
				point.clone().applyMatrix4(toHead).multiplyScalar(inches)
			);
		}
	});
	const up = hatPoints
		.reduce((sum, point) => sum.add(point), new Vector3())
		.normalize();
	const side =
		Math.abs(up.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
	const across = side.addScaledVector(up, -side.dot(up)).normalize();
	const along = new Vector3().crossVectors(up, across);
	const column = (point: Vector3) =>
		`${Math.floor(point.dot(across))} ${Math.floor(point.dot(along))}`;
	const crown = new Map<string, number>();
	for (const point of headPoints) {
		const key = column(point);
		crown.set(
			key,
			Math.max(crown.get(key) ?? Number.NEGATIVE_INFINITY, point.dot(up))
		);
	}
	let gap = Number.POSITIVE_INFINITY;
	for (const point of hatPoints) {
		const top = crown.get(column(point));
		if (top !== undefined) {
			gap = Math.min(gap, point.dot(up) - top);
		}
	}
	return gap;
}

const HATTED = hatted();

describe("the season's hat sits on every robot's head", () => {
	test.skipIf(HATTED.length === 0)(
		`${HATTED.length} robot models whose files are here`,
		async () => {
			// Each model's gap in its own head's scale.
			const gaps = new Map<string, number>();
			const faults: string[] = [];
			for (const { hat, preview } of HATTED) {
				// biome-ignore lint/performance/noAwaitInLoops: one robot in memory at a time
				const made = await build(preview, markModels);
				const gap = hatGap(made, hat);
				if (preview.headScale === undefined) {
					gaps.set(
						preview.model,
						hatGap(made, hat, GIANT_HEAD_SCALE[preview.model] ?? 1)
					);
				}
				made.merc.release();
				if (gap > FLOAT) {
					faults.push(
						`${preview.model}: ${hat.join(", ")} floats ${gap.toFixed(2)} in over its head`
					);
				}
			}
			// A giant's hat sits as its class robot's does, scaled with the head.
			for (const model of Object.keys(GIANT_HEAD_SCALE)) {
				const giant = gaps.get(model);
				const own = gaps.get(model.replace(/_boss$/, ""));
				if (
					giant !== undefined &&
					own !== undefined &&
					Math.abs(giant - own) > GIANT_FIT
				) {
					faults.push(
						`${model}: hat ${giant.toFixed(2)} off its head in its head's scale, its class robot's ${own.toFixed(2)} in`
					);
				}
			}
			expect(faults).toEqual([]);
		},
		GLB_TIMEOUT * 10
	);
});

describe("the hat check catches a floating hat", () => {
	const giantHatted = HATTED.find(
		(each) => GIANT_HEAD_SCALE[each.preview.model] !== undefined
	);

	test.skipIf(!giantHatted)(
		"a giant's hat left at its class head's size floats",
		async () => {
			const { hat, preview: giant } = giantHatted as (typeof HATTED)[0];
			const scale = GIANT_HEAD_SCALE[giant.model] ?? 1;
			const made = await build(giant, markModels);
			// Undo the fit: grow the hat back by the head's scale.
			for (const mesh of drawnMeshes(made.merc.root, (each) =>
				hat.includes(each.userData.robotItem as string)
			)) {
				for (const inverse of mesh.skeleton.boneInverses) {
					inverse.premultiply(
						new Matrix4().makeScale(1 / scale, 1 / scale, 1 / scale)
					);
				}
			}
			const gap = hatGap(made, hat);
			made.merc.release();
			expect(gap).toBeGreaterThan(FLOAT);
		},
		GLB_TIMEOUT
	);
});

/** How far a robot GLB's head reaches from its head bone, as built. */
async function headReach(file: string): Promise<number> {
	const { scene } = await loadGlbFile(file);
	const head = scene.getObjectByName("bip_head") ?? null;
	const own = drawnMeshes(
		scene,
		(mesh) =>
			![mesh.material]
				.flat()
				.some((material) => material.name.startsWith("models/weapons/"))
	);
	if (!head) {
		return 0;
	}
	const centre = head.getWorldPosition(new Vector3());
	let reach = 0;
	eachDrawnVertex(own, new Vector3(), (point, mesh, vertex) => {
		if (headBorne(mesh, vertex, head)) {
			reach = Math.max(reach, point.distanceTo(centre));
		}
	});
	return reach;
}

describe("a giant's head", () => {
	test(
		"is its class robot's at GIANT_HEAD_SCALE",
		async () => {
			const off = await Promise.all(
				Object.entries(GIANT_HEAD_SCALE).map(async ([model, scale]) => {
					const giant = fileOf(`${SITE}robots/models/${model}.glb`);
					const own = fileOf(
						`${SITE}robots/models/${model.replace(/_boss$/, "")}.glb`
					);
					if (!(giant && own)) {
						return `${model}: no GLBs to measure`;
					}
					const [big, small] = await Promise.all([
						headReach(giant),
						headReach(own),
					]);
					const ratio = small > 0 ? big / small : 0;
					return Math.abs(ratio - scale) <= 0.01
						? null
						: `${model}: ${ratio.toFixed(4)}`;
				})
			);
			expect(off.filter(Boolean)).toEqual([]);
		},
		GLB_TIMEOUT
	);
});
