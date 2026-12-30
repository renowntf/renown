import { describe, expect, test } from "bun:test";
import { sheens, weaponForDefindex } from "@renown/game-data";

import { professionalLoadout, sheenWeapon } from "./sheen-weapons";

describe("the weapon a sheen is shown on", () => {
	test("every sheen has a stock primary of the class that holds it", () => {
		expect(sheens).toHaveLength(7);
		for (const { sheen } of sheens) {
			const shown = sheenWeapon(sheen);
			const weapon = weaponForDefindex(shown.defindex);
			expect(weapon?.classSlots[shown.classId]).toBe("primary");
			expect(weapon?.name).toBe(shown.name);
			// The gun on the tile is the model of that very weapon.
			expect(weapon?.model).toEndWith(
				shown.url.split("/").at(-1)?.replace(".glb", ".mdl") ?? "none"
			);
		}
	});

	test("the Professional view is that weapon at killstreak tier 3", () => {
		expect(professionalLoadout(4)).toEqual([
			{ defindex: 15, killstreak: 3, position: "primary", quality: 6, sheen: 4 },
		]);
	});
});
