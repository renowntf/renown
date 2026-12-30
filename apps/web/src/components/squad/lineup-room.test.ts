import { describe, expect, test } from "bun:test";

import { floorBand } from "./lineup-room";

describe("floorBand", () => {
	test("keeps the usual floor in a tall room, and more for a tall plate", () => {
		expect(floorBand(false, false, true, 44)).toBe(96);
		expect(floorBand(false, false, true, 108)).toBe(122);
	});

	test("stands a low lobby's one row right behind the plates", () => {
		expect(floorBand(false, false, true, 44, true)).toBe(58);
		expect(floorBand(false, false, true, 108, true)).toBe(122);
	});

	test("keeps the usual floor until a plate is measured", () => {
		expect(floorBand(false, false, true, 0, true)).toBe(96);
	});
});
