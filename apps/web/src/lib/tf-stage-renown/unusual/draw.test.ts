// What the drawing of an Unusual effect hands to the graphics card: which
// picture of the sheet, how long a trail is, where each particle is, and
// that none of it counts for the merc's size.

import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import { drawSystem, tailOf } from "./draw";
import type { Draw } from "./effect";
import { shownAt, WHOLE } from "./frames";
import type { Particle } from "./live";
import { vec } from "./math";
import { STEP } from "./play";
import { burst, played } from "./test-kit";

const SPRITE: Draw = { blend: "alpha", kind: "sprite", sprite: "spark" };
const LEFT = [0, 0, 0.5, 1];
const RIGHT = [0.5, 0, 1, 1];
const SHEET = {
	"0": {
		frames: [
			[1, ...LEFT],
			[1, ...RIGHT],
		],
	},
	"1": {
		frames: [
			[1, ...LEFT],
			[1, ...RIGHT],
		],
		once: 1,
	},
};

describe("the picture of the sheet", () => {
	test("a plain texture is always whole", () => {
		expect(shownAt({}, SPRITE, 3, 9, 1).now).toEqual(WHOLE);
		expect(shownAt(undefined, SPRITE, 0, 0, 1).now).toEqual(WHOLE);
	});

	test("it starts over, and goes from one picture into the next", () => {
		const draw = { ...SPRITE, rate: 1 };
		expect(shownAt(SHEET, draw, 0, 0, 5)).toEqual({
			mix: 0,
			next: RIGHT,
			now: LEFT,
		});
		const late = shownAt(SHEET, draw, 0, 0.75, 5);
		expect([late.now, late.next, late.mix]).toEqual([RIGHT, LEFT, 0.5]);
		expect(shownAt(SHEET, draw, 0, 1.25, 5).now).toEqual(LEFT);
		expect(shownAt(SHEET, { ...draw, jump: 1 }, 0, 0.75, 5).mix).toBe(0);
	});

	test("one that plays once stays on its last picture", () => {
		expect(shownAt(SHEET, { ...SPRITE, rate: 1 }, 1, 9, 20).now).toEqual(
			RIGHT
		);
	});

	test("frames a second, and once in a life", () => {
		const fast = { ...SPRITE, fps: 1, rate: 4 };
		expect(shownAt(SHEET, fast, 0, 0.3, 9).now).toEqual(RIGHT);
		const fit = { ...SPRITE, fit: 1 };
		expect(shownAt(SHEET, fit, 0, 3, 8).now).toEqual(LEFT);
		expect(shownAt(SHEET, fit, 0, 5, 8).now).toEqual(RIGHT);
	});
});

test("a trail is as long as its speed, within its limits", () => {
	const going = (speed: number): Particle => ({
		...(played({ emitters: [burst(1)] }, STEP).particles[0] as Particle),
		pos: vec(speed * STEP, 0, 0),
		prev: vec(),
		trail: 0.1,
	});
	const draw: Draw = { ...SPRITE, kind: "trail", max: 20, min: 2 };
	const long = (speed: number, age = 1, fade = 0) =>
		-tailOf(going(speed), { ...draw, fade }, age, STEP).x;
	expect(long(100)).toBeCloseTo(10);
	expect(long(1000)).toBeCloseTo(20);
	expect(long(1)).toBeCloseTo(2);
	expect(long(100, 0.5, 2)).toBeCloseTo(2.5);
	expect(long(0)).toBeCloseTo(0);
});

describe("on the graphics card", () => {
	const live = played(
		{
			emitters: [burst(5)],
			initializers: [
				{
					"offset max": [1, 2, 3],
					"offset min": [1, 2, 3],
					op: "Position Modify Offset Random",
				},
			],
		},
		0.1
	);
	const make = (room: number) =>
		drawSystem(THREE, () => live, SPRITE, {}, new THREE.Texture(), {
			order: 1,
			room,
			step: STEP,
		});

	test("TF2's inches with z up become the stage's units with y up", () => {
		const { mesh, write } = make(10);
		write(0.5, { x: 0, y: 0, z: 0 });
		const geometry = mesh.geometry as THREE.InstancedBufferGeometry;
		expect(geometry.instanceCount).toBe(5);
		const at = geometry.getAttribute("iAt");
		expect([at.getX(0), at.getY(0), at.getZ(0)]).toEqual([0.5, 1.5, -1]);
	});

	test("no more particles than there is room for", () => {
		const { mesh, write } = make(3);
		write(1, null);
		expect((mesh.geometry as THREE.InstancedBufferGeometry).instanceCount).toBe(
			3
		);
	});

	test("the merc stays as big as he was", () => {
		const merc = new THREE.Group();
		merc.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2)));
		const { mesh, write } = make(10);
		write(100, null);
		merc.add(mesh);
		const size = new THREE.Box3().setFromObject(merc);
		expect(size.getSize(new THREE.Vector3()).toArray()).toEqual([2, 2, 2]);
	});
});
