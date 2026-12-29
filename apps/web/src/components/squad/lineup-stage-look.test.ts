// The heads of the lineup's stage (lineup-stage-look.ts) on a plain neck:
// the three bones a look turns, by TF2's names, standing straight. The stage
// takes every turn off, moves the poses and turns again, each frame; so does
// this test.

import { beforeEach, describe, expect, test } from "bun:test";
// biome-ignore lint/performance/noNamespaceImport: the stage takes the three.js namespace itself, as the page gives it
import * as THREE from "three";

import { GAZE_YAW } from "@/lib/tf-stage/gaze";
import { measureGazeRig } from "@/lib/tf-stage/head-turn";

import type { Built } from "./lineup-stage-kit";
import { createStageLooks, type StageLooks } from "./lineup-stage-look";

const DEGREES = 180 / Math.PI;
const FRAME = 1 / 30;
const BOX = { height: 200, left: 0, top: 0, width: 200 };
const LEFT_OUT = new Map();

let chest: THREE.Object3D;
let head: THREE.Object3D;
let built: Built;
let looks: StageLooks;

function bone(name: string, parent: THREE.Object3D): THREE.Object3D {
	const made = new THREE.Object3D();
	made.name = name;
	parent.add(made);
	return made;
}

/** Where the head faces, in degrees round from the front. */
function headYaw(): number {
	const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(
		head.getWorldQuaternion(new THREE.Quaternion())
	);
	return Math.atan2(facing.x, facing.z) * DEGREES;
}

function frames(count: number, seconds = FRAME) {
	for (let frame = 0; frame < count; frame += 1) {
		looks.release([built]);
		looks.turn(new Map([[0, built]]), seconds);
	}
}

beforeEach(() => {
	const holder = new THREE.Group();
	chest = bone("bip_spine_3", holder);
	head = bone("bip_head", bone("bip_neck", chest));
	built = {
		head,
		headLift: 0,
		holder,
		merc: { gaze: measureGazeRig(THREE, holder) },
		taunt: null,
	} as unknown as Built;
	const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 80);
	camera.position.z = 20;
	camera.updateMatrixWorld();
	const canvas = { getBoundingClientRect: () => BOX };
	looks = createStageLooks(THREE, canvas as HTMLCanvasElement, camera);
});

describe("A head on the stage", () => {
	test("eases to where it looks, and back to its pose", () => {
		looks.want(new Map([[0, { pitch: 0, yaw: 40 }]]));
		frames(1);
		expect(headYaw()).toBeGreaterThan(0);
		expect(headYaw()).toBeLessThan(20);
		frames(60);
		expect(headYaw()).toBeCloseTo(40, 0);
		looks.want(LEFT_OUT);
		frames(1);
		expect(headYaw()).toBeGreaterThan(20);
		frames(60);
		expect(headYaw()).toBeCloseTo(0, 5);
	});

	test("goes no further round than the neck does from the chest", () => {
		chest.rotation.y = -60 / DEGREES;
		looks.want(new Map([[0, { pitch: 0, yaw: 60 }]]));
		frames(60);
		expect(headYaw()).toBeCloseTo(-60 + GAZE_YAW * DEGREES, 0);
	});

	test("lets go as a taunt starts, without a jump", () => {
		looks.want(new Map([[0, { pitch: 0, yaw: 40 }]]));
		frames(60);
		built.taunt = {} as Built["taunt"];
		// The frame drawn as the taunt starts: no time has passed.
		frames(1, 0);
		expect(headYaw()).toBeCloseTo(40, 0);
		frames(1);
		expect(headYaw()).toBeGreaterThan(20);
		expect(headYaw()).toBeLessThan(39);
		frames(60);
		expect(headYaw()).toBeCloseTo(0, 5);
	});

	test("looks to the pointer's side of its own eyes", () => {
		expect(looks.aimTo(built, 100, 100)).toEqual({ pitch: 0, yaw: 0 });
		expect(looks.aimTo(built, 200, 100)?.yaw).toBeGreaterThan(20);
		expect(looks.aimTo(built, 0, 100)?.yaw).toBeLessThan(-20);
		expect(looks.aimTo(built, 100, 0)?.pitch).toBeGreaterThan(20);
	});
});
