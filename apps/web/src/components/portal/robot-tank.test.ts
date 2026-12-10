// The Tank's 3D preview has its treads and bomb mechanism: the served
// robots/models/tank.glb, loaded and shown as the stage shows it (its body
// groups at choice 0), has a drawn part riding each joint TF2 bonemerges a
// model onto (robot-tank-check.ts). A Tank with a part hidden is caught.

import { describe, expect, test } from "bun:test";
import { join } from "node:path";

import type * as Three from "three";

import { showWornBodygroups } from "@/lib/tf-stage/bodygroups";
import { isSkinnedMesh } from "@/lib/tf-stage/tree";
import { loadGlbFile } from "@/lib/tf-stage-renown/grip";
import { GLB_TIMEOUT, RENOWN_PUBLIC } from "@/lib/tf-stage-renown/real-assets";

import { ridingBone, TANK_PARTS, tankPartsMissing } from "./robot-tank-check";

const TANK_GLB = join(RENOWN_PUBLIC, "robots", "models", "tank.glb");

async function shownTank() {
	const { scene } = await loadGlbFile(TANK_GLB);
	showWornBodygroups(scene);
	return scene;
}

describe("the Tank has its treads and bomb mechanism", () => {
	test(
		"the served tank.glb draws both treads and the bomb mechanism",
		async () => {
			expect(tankPartsMissing(await shownTank())).toEqual([]);
		},
		GLB_TIMEOUT
	);

	test(
		"a Tank with a part hidden is caught, part by part",
		async () => {
			const tank = await shownTank();
			for (const part of TANK_PARTS) {
				const hidden: Three.Object3D[] = [];
				tank.traverse((child) => {
					if (isSkinnedMesh(child) && ridingBone(child) === part.bone) {
						child.visible = false;
						hidden.push(child);
					}
				});
				expect(tankPartsMissing(tank)).toEqual([part.name]);
				for (const child of hidden) {
					child.visible = true;
				}
			}
			expect(tankPartsMissing(tank)).toEqual([]);
		},
		GLB_TIMEOUT
	);
});
