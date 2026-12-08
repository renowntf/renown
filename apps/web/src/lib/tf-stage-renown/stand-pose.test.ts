// Pose from data: every held weapon of every class has the stand pose of its
// anim slot (items_game), and the Demoman's launchers take each other's, as
// in TF2. A class without a weapon's pose fails. Read from the catalogs and
// stand poses in public/ (no GLB).

import { describe, expect, test } from "bun:test";

import { mercOutfit } from "./catalog";
import { CLASS_IDS, catalogOf, posesMissing, stancesOf } from "./real-assets";

const demoman = catalogOf("demoman");

describe("pose from data: each weapon stands in its anim slot's pose", () => {
	test("the Demoman's launchers take each other's poses, as in TF2", () => {
		expect(mercOutfit(demoman, []).pose).toBe("secondary");
		expect(mercOutfit(demoman, [], { hold: "secondary" }).pose).toBe("primary");
		expect(demoman.items).toMatchObject({
			"19": { a: "secondary" },
			"20": { a: "primary" },
		});
	});

	test("every held weapon of every class has its TF2 stand pose", () => {
		for (const cls of CLASS_IDS) {
			expect(posesMissing(catalogOf(cls), stancesOf(cls))).toEqual([]);
		}
	});

	test("a class without a weapon's pose fails (no item1: the Eyelander)", () => {
		const { item1: _item1, ...stances } = stancesOf("demoman");
		expect(posesMissing(demoman, stances)).toContain(
			"132 The Eyelander: item1"
		);
	});
});
