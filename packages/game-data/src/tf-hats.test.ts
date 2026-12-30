import { describe, expect, test } from "bun:test";

import { catalogHat } from "./tf-hats";

describe("a Catalog hat in TF2's numbers", () => {
	test("a paintable hat wears the paint, Team Spirit in both colours", () => {
		expect(catalogHat("hat-bonk-helm", "paint-pink-as-hell")).toMatchObject({
			classes: ["scout"],
			defindex: 106,
			paint: [0xff_69_b4, 0xff_69_b4],
		});
		expect(catalogHat("hat-bonk-helm", "paint-team-spirit")?.paint).toEqual([
			0xb8_38_3b, 0x58_85_a2,
		]);
	});

	test("a hat TF2 does not paint keeps its colour", () => {
		const hat = catalogHat("hat-team-captain", "paint-pink-as-hell");
		expect(hat).toMatchObject({ classes: [], defindex: 378 });
		expect(hat && "paint" in hat).toBe(false);
	});

	test("the birthday crate's Party Hat is TF2's own", () => {
		expect(catalogHat("hat-party-hat")).toMatchObject({
			classes: [],
			defindex: 537,
		});
	});

	test("anything else is no hat", () => {
		expect(catalogHat(undefined)).toBeNull();
		expect(catalogHat("hat-unknown")).toBeNull();
		expect(catalogHat("paint-pink-as-hell")).toBeNull();
	});
});
