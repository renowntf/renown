import { describe, expect, test } from "bun:test";

import { type Attachment, eyePlace } from "./sheen-eye-place";

// The points of TF2's own class models, rounded.

function point(name: string, x: number, y: number, z: number): Attachment {
	return {
		bone: "bip_head",
		local: [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z],
		name,
	};
}

describe("eyePlace", () => {
	test("the Soldier's flames start at his eyes, not on his cheeks", () => {
		const soldier = [
			point("lefteye", 1.24, -3.42, -4.19),
			point("righteye", -1.24, -3.42, -4.19),
			point("eyeglow_L", 1.52, -2.34, -5.49),
			point("eyeglow_R", -1.52, -2.34, -5.49),
		];
		expect(eyePlace(soldier, "left")).toEqual({
			at: [1.24, -3.42, -5.49],
			bone: "bip_head",
		});
		expect(eyePlace(soldier, "right")?.at).toEqual([-1.24, -3.42, -5.49]);
	});

	test("the Pyro has no eyes, so his stay on the mask's lenses", () => {
		const pyro = [
			point("eyeglow_L", 2.06, -6.25, -3.71),
			point("eyeglow_R", -2.06, -6.25, -3.71),
		];
		expect(eyePlace(pyro, "left")?.at).toEqual([2.06, -6.25, -3.71]);
		expect(eyePlace(pyro, "right")?.at).toEqual([-2.06, -6.25, -3.71]);
	});

	test("the Demoman's patch keeps its glow point", () => {
		const demoman = [
			point("righteye", -1.42, -2.43, -3.77),
			point("eyeglow_L", 1.52, -2.37, -5.31),
			point("eyeglow_R", -1.52, -2.37, -5.31),
		];
		expect(eyePlace(demoman, "left")?.at).toEqual([1.52, -2.37, -5.31]);
		expect(eyePlace(demoman, "right")?.at).toEqual([-1.42, -2.43, -5.31]);
	});

	test("a model without glow points has no flames", () => {
		expect(eyePlace([point("lefteye", 1, -2, -3)], "left")).toBeNull();
	});
});
