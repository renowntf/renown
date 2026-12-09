import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { Matrix4, Quaternion, Vector3 } from "three";

// Every robot stands upright in every stand pose of its model's pose file
// (tools/tf-loadout/robot_stances.py): posed bone by bone on the robot GLB's
// own skeleton, its head is well above its feet. A pose put into the wrong
// space (the root bone turned the way the GLB's rest pose has it, not its
// clip) lays the robot on its back.

const PUBLIC = join(
	import.meta.dir,
	"..",
	"..",
	"..",
	"public",
	"assets",
	"renown"
);
const MODELS = join(PUBLIC, "robots", "models");
const STANCES = join(PUBLIC, "stances", "robots");
/** Head over feet, in metres: the smallest robot stands about 1.3 m. */
const MIN_HEIGHT = 0.8;

type Pose = Record<string, number[]>;

interface GlbNode {
	children?: number[];
	name?: string;
	rotation?: [number, number, number, number];
	scale?: [number, number, number];
	translation?: [number, number, number];
}

/** The node tree of a GLB, from its JSON chunk. */
function glbNodes(model: string): GlbNode[] {
	const data = readFileSync(join(MODELS, `${model}.glb`));
	const length = data.readUInt32LE(12);
	return JSON.parse(data.subarray(20, 20 + length).toString("utf8")).nodes;
}

/** Where each named node sits, with the pose's bones in their pose. */
function posedPositions(nodes: GlbNode[], pose: Pose): Map<string, Vector3> {
	const parent = new Map<number, number>();
	nodes.forEach((node, index) => {
		for (const child of node.children ?? []) {
			parent.set(child, index);
		}
	});
	const local = nodes.map((node) => {
		const key = node.name ? pose[node.name] : undefined;
		const rotation = key
			? new Quaternion(key[0], key[1], key[2], key[3]).normalize()
			: new Quaternion(...(node.rotation ?? [0, 0, 0, 1]));
		const moved = key?.slice(4, 7).some((value) => value !== 0);
		const position = new Vector3(
			...((moved ? key?.slice(4, 7) : node.translation) ?? [0, 0, 0])
		);
		const scale = new Vector3(...(node.scale ?? [1, 1, 1]));
		return new Matrix4().compose(position, rotation, scale);
	});
	const world = new Map<number, Matrix4>();
	const worldOf = (index: number): Matrix4 => {
		const hit = world.get(index);
		if (hit) {
			return hit;
		}
		const above = parent.get(index);
		const matrix =
			above === undefined
				? (local[index] as Matrix4)
				: worldOf(above)
						.clone()
						.multiply(local[index] as Matrix4);
		world.set(index, matrix);
		return matrix;
	};
	const out = new Map<string, Vector3>();
	nodes.forEach((node, index) => {
		if (node.name) {
			out.set(node.name, new Vector3().setFromMatrixPosition(worldOf(index)));
		}
	});
	return out;
}

/** Head height over the higher foot, in the GLB's up (Y). */
function standingHeight(nodes: GlbNode[], pose: Pose): number {
	const at = posedPositions(nodes, pose);
	const head = at.get("bip_head");
	const feet = [at.get("bip_foot_L"), at.get("bip_foot_R")];
	if (!(head && feet[0] && feet[1])) {
		throw new Error("no head or feet");
	}
	return head.y - Math.max(feet[0].y, feet[1].y);
}

const files = readdirSync(STANCES).filter((name) => name.endsWith(".json"));

describe("robots stand upright in their stand poses", () => {
	test("there is a pose file for every robot model but the Tank", () => {
		const models = readdirSync(MODELS)
			.filter((name) => name.endsWith(".glb") && name !== "tank.glb")
			.sort();
		expect(files.map((name) => name.replace(".json", ".glb")).sort()).toEqual(
			models
		);
	});

	test("every pose of every robot model stands it on its feet", () => {
		const fallen: string[] = [];
		for (const file of files) {
			const model = file.slice(0, -".json".length);
			const nodes = glbNodes(model);
			const poses = JSON.parse(
				readFileSync(join(STANCES, file), "utf8")
			) as Record<string, Pose>;
			for (const [slot, pose] of Object.entries(poses)) {
				const height = standingHeight(nodes, pose);
				if (height < MIN_HEIGHT) {
					fallen.push(`${model} ${slot}: ${height.toFixed(2)} m`);
				}
			}
		}
		expect(fallen).toEqual([]);
	});

	test("a pose with the root bone turned onto its back is caught", () => {
		const nodes = glbNodes("demo_boss");
		const poses = JSON.parse(
			readFileSync(join(STANCES, "demo_boss.json"), "utf8")
		) as Record<string, Pose>;
		const pose = poses.item1 as Pose;
		const root = pose.bip_pelvis as number[];
		// The turn the GLB's rest pose gives its root: a quarter turn on X.
		const turn = new Quaternion().setFromAxisAngle(
			new Vector3(1, 0, 0),
			-Math.PI / 2
		);
		const turned = turn
			.clone()
			.multiply(new Quaternion(root[0], root[1], root[2], root[3]));
		const position = new Vector3(root[4], root[5], root[6]).applyQuaternion(
			turn
		);
		const fallen = {
			...pose,
			bip_pelvis: [...turned.toArray(), ...position.toArray()],
		};
		expect(standingHeight(nodes, pose)).toBeGreaterThan(MIN_HEIGHT);
		expect(standingHeight(nodes, fallen)).toBeLessThan(MIN_HEIGHT);
	});
});
