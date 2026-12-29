import { describe, expect, test } from "bun:test";

import { STILL_SHEEN, sheenAt } from "./sheen-time";

describe("one pass of a killstreak sheen", () => {
	test("it starts past one end of the gun and stops past the other", () => {
		expect(sheenAt(0)).toEqual({ at: -0.7, power: 0 });
		expect(sheenAt(0.18).at).toBeCloseTo(0);
		expect(sheenAt(0.18).power).toBeCloseTo(1);
		expect(sheenAt(0.359).at).toBeGreaterThan(0.65);
	});

	test("the gun rests in its own paint for most of the period", () => {
		for (const turn of [0.36, 0.5, 0.99]) {
			expect(sheenAt(turn).power).toBe(0);
		}
	});

	test("it only ever moves forward, and never brighter than full", () => {
		let last = Number.NEGATIVE_INFINITY;
		for (let turn = 0; turn < 0.36; turn += 0.01) {
			const { at, power } = sheenAt(turn);
			expect(at).toBeGreaterThan(last);
			expect(power).toBeGreaterThanOrEqual(0);
			expect(power).toBeLessThanOrEqual(1);
			last = at;
		}
	});

	test("the still sheen is on the gun", () => {
		expect(Math.abs(STILL_SHEEN.at)).toBeLessThan(0.5);
		expect(STILL_SHEEN.power).toBeGreaterThan(0);
	});
});
