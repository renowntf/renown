import { describe, expect, test } from "bun:test";

import { flakesFor } from "./snowfall";

// How many flakes fall on which screen, and that a turned phone or a new
// window size does not start the snow again.

const DESKTOP = { height: 1080, phone: false, width: 1920 };
const PHONE = { height: 823, phone: true, width: 412 };

describe("flakesFor", () => {
	test("a large screen gets 50 flakes, a phone 13, a tablet 22", () => {
		expect(flakesFor([], DESKTOP)).toHaveLength(50);
		expect(flakesFor([], PHONE)).toHaveLength(13);
		expect(
			flakesFor([], { height: 1366, phone: true, width: 1024 })
		).toHaveLength(22);
		expect(
			flakesFor([], { height: 320, phone: true, width: 320 })
		).toHaveLength(12);
	});

	test("every flake starts on the screen, each at its own height", () => {
		const flakes = flakesFor([], DESKTOP);
		for (const flake of flakes) {
			expect(flake.fallen).toBeGreaterThanOrEqual(0);
			expect(flake.fallen).toBeLessThan(flake.fall);
			expect(flake.x).toBeGreaterThanOrEqual(0);
			expect(flake.x).toBeLessThan(1);
		}
		expect(new Set(flakes.map((flake) => flake.fallen)).size).toBe(50);
	});

	test("a new screen size keeps the flakes that fall already", () => {
		const phone = flakesFor([], PHONE);
		const wide = flakesFor(phone, DESKTOP);
		expect(wide.slice(0, phone.length)).toEqual(phone);
		expect(new Set(wide.map((flake) => flake.id)).size).toBe(50);
		expect(flakesFor(wide, PHONE)).toEqual(phone);
		expect(flakesFor(phone, { ...PHONE, height: 830 })).toBe(phone);
	});
});
