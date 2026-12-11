// Decorated weapons on the Loadout: named as TF2 names them, the war paint
// before the weapon and the wear after it, from the game's own names.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { TfWornItem } from "@renown/game-data";

import { parsePaintKits, warPaintName } from "./use-paint-kits";
import { tfItemTitle } from "./use-tf-loadout";

const KITS = parsePaintKits(
	JSON.parse(
		readFileSync(
			join(import.meta.dir, "../../../public/assets/renown/tf/paintkits.json"),
			"utf8"
		)
	)
);

/** TF2's unused slots are named by their number, "123: ...". */
const UNUSED_SLOT = /^\d+:/;

function weapon(over: Partial<TfWornItem>): TfWornItem {
	return { defindex: 205, position: "primary", quality: 15, ...over };
}

describe("War paint names", () => {
	test("the catalog holds TF2's names and every older decorated weapon", () => {
		expect(Object.keys(KITS.names).length).toBeGreaterThanOrEqual(250);
		expect(KITS.names["0"]).toBe("Red Rock Roscoe");
		expect(KITS.names["14"]).toBe("Night Owl");
		expect(KITS.names["102"]).toBe("Wrapped Reviver Mk.II");
		expect(KITS.names["390"]).toBe("Dragon Slayer");
		expect(KITS.legacy["15000"]).toBe(14);
		expect(Object.keys(KITS.legacy).length).toBe(158);
		for (const [defindex, kit] of Object.entries(KITS.legacy)) {
			expect(Number(defindex)).toBeGreaterThanOrEqual(15_000);
			expect(Number(defindex)).toBeLessThanOrEqual(15_158);
			expect(KITS.names[String(kit)]).toBeTruthy();
		}
	});

	test("no name is a leftover of TF2's unused slots", () => {
		for (const name of Object.values(KITS.names)) {
			expect(name).not.toContain("Unused");
			expect(name).not.toMatch(UNUSED_SLOT);
		}
	});

	test("a war-painted weapon reads war paint, weapon, wear", () => {
		expect(
			tfItemTitle(
				"The Rocket Launcher",
				weapon({ warPaint: 390, wear: 1 }),
				KITS
			)
		).toBe("Dragon Slayer Rocket Launcher (Factory New)");
		expect(
			tfItemTitle("Scattergun", weapon({ warPaint: 0, wear: 5 }), KITS)
		).toBe("Red Rock Roscoe Scattergun (Battle Scarred)");
	});

	test("an older decorated weapon takes its war paint from its item", () => {
		expect(
			tfItemTitle(
				"The Sniper Rifle",
				weapon({ defindex: 15_000, wear: 3 }),
				KITS
			)
		).toBe("Night Owl Sniper Rifle (Field-Tested)");
	});

	test("Strange and Killstreak stand before the war paint", () => {
		expect(
			tfItemTitle(
				"The Rocket Launcher",
				weapon({ killstreak: 2, quality: 11, warPaint: 102, wear: 2 }),
				KITS
			)
		).toBe(
			"Strange Specialized Killstreak Wrapped Reviver Mk.II Rocket Launcher (Minimal Wear)"
		);
	});

	test("an unknown war paint is left out, never made up", () => {
		const item = weapon({ warPaint: 64_000, wear: 4 });
		expect(warPaintName(item, KITS)).toBeUndefined();
		expect(tfItemTitle("The Rocket Launcher", item, KITS)).toBe(
			"Rocket Launcher (Well-Worn)"
		);
		// Before the names are in, the weapon and its wear still read right.
		expect(
			tfItemTitle("The Rocket Launcher", weapon({ warPaint: 390, wear: 1 }))
		).toBe("Rocket Launcher (Factory New)");
	});

	test("a custom name still wins, and plain items are unchanged", () => {
		expect(
			tfItemTitle(
				"X",
				weapon({ customName: "Bob", warPaint: 390, wear: 1 }),
				KITS
			)
		).toBe('"Bob"');
		expect(
			tfItemTitle("The Rocket Launcher", weapon({ quality: 6 }), KITS)
		).toBe("The Rocket Launcher");
		expect(
			tfItemTitle("The Rocket Launcher", weapon({ quality: 11 }), KITS)
		).toBe("Strange Rocket Launcher");
	});

	test("a malformed file gives no names", () => {
		expect(parsePaintKits(null)).toEqual({ legacy: {}, names: {} });
		expect(
			parsePaintKits({
				legacy: { "15000": "14", "15001": -1 },
				names: { "1": 5 },
			})
		).toEqual({ legacy: {}, names: {} });
	});
});
