import { describe, expect, test } from "bun:test";

import {
	type Attachment,
	eyePlace,
	eyeSpan,
	flameStart,
	HEAVY_EYE_SPAN,
	type Point,
} from "./sheen-eye-place";

// The points of TF2's own class models, rounded. The eyes look down the
// head bone's -z.

function point(
	name: string,
	x: number,
	y: number,
	z: number,
	look: Point = [0, 0, -1]
): Attachment {
	return {
		bone: "bip_head",
		local: [look[0], 0, 0, x, look[1], 1, 0, y, look[2], 0, 1, z],
		name,
	};
}

const soldier = [
	point("lefteye", 1.24, -3.42, -4.19),
	point("righteye", -1.24, -3.42, -4.19),
	point("eyeglow_L", 1.52, -2.34, -5.49),
	point("eyeglow_R", -1.52, -2.34, -5.49),
];

const near = (got: Point, want: Point) => {
	for (const [i, value] of want.entries()) {
		expect(got[i]).toBeCloseTo(value, 5);
	}
};

describe("flameStart", () => {
	test("a bare eye's flame starts an inch in front of it", () => {
		const left = eyePlace(soldier, "left");
		const right = eyePlace(soldier, "right");
		if (!(left && right)) {
			throw new Error("no places");
		}
		near(flameStart(left, false), [1.24, -3.42, -5.19]);
		near(flameStart(right, false), [-1.24, -3.42, -5.19]);
	});

	test("a covered eye's flame starts at TF2's glow point", () => {
		const left = eyePlace(soldier, "left");
		if (!left) {
			throw new Error("no place");
		}
		expect(flameStart(left, true)).toEqual([1.52, -2.34, -5.49]);
	});

	test("a glow point closer than an inch keeps its distance", () => {
		const scout = [
			point("lefteye", 1, -2, -4),
			point("eyeglow_L", 1.1, -2, -4.5),
		];
		const left = eyePlace(scout, "left");
		if (!left) {
			throw new Error("no place");
		}
		near(flameStart(left, false), [1, -2, -4.5]);
	});

	test("an eye that looks down a little sends its flame that way", () => {
		const scout = [
			point("lefteye", 1.25, -2.69, -3.29, [0, -0.6, -0.8]),
			point("eyeglow_L", 1.34, -2.74, -4.67),
		];
		const left = eyePlace(scout, "left");
		if (!left) {
			throw new Error("no place");
		}
		near(flameStart(left, false), [1.25, -3.29, -4.09]);
	});

	test("the Pyro has no eyes, so his stay on the mask's lenses", () => {
		const pyro = [
			point("eyeglow_L", 2.06, -6.25, -3.71),
			point("eyeglow_R", -2.06, -6.25, -3.71),
		];
		const left = eyePlace(pyro, "left");
		const right = eyePlace(pyro, "right");
		if (!(left && right)) {
			throw new Error("no places");
		}
		expect(flameStart(left, false)).toEqual([2.06, -6.25, -3.71]);
		expect(flameStart(right, false)).toEqual([-2.06, -6.25, -3.71]);
		expect(eyeSpan(left, right)).toBe(HEAVY_EYE_SPAN);
	});

	test("the Demoman's patch keeps its glow point", () => {
		const demoman = [
			point("righteye", -1.42, -2.43, -3.77),
			point("eyeglow_L", 1.52, -2.37, -5.31),
			point("eyeglow_R", -1.52, -2.37, -5.31),
		];
		const left = eyePlace(demoman, "left");
		const right = eyePlace(demoman, "right");
		if (!(left && right)) {
			throw new Error("no places");
		}
		expect(left.eye).toBeNull();
		expect(flameStart(left, false)).toEqual([1.52, -2.37, -5.31]);
		near(flameStart(right, false), [-1.42, -2.43, -4.77]);
		expect(eyeSpan(left, right)).toBeCloseTo(2.84, 5);
	});
});

describe("eyePlace", () => {
	test("the span of two eyes is how far apart they are", () => {
		const left = eyePlace(soldier, "left");
		const right = eyePlace(soldier, "right");
		if (!(left && right)) {
			throw new Error("no places");
		}
		expect(eyeSpan(left, right)).toBeCloseTo(2.48, 5);
	});

	test("a model without glow points has no flames", () => {
		expect(eyePlace([point("lefteye", 1, -2, -3)], "left")).toBeNull();
	});
});
