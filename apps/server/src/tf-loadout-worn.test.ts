// Worn weapons in a game server's report: TF2 equips shields, boots and
// backpacks as wearables, so the plugin sends them with no weapon slot (a
// Demoman's shield as his secondary). Each must land in its weapon position,
// never in a cosmetic one where it would push a hat out of the Loadout.

import { describe, expect, test } from "bun:test";
import { type TfClassId, WEAPONS } from "@renown/game-data";

import { gameClassLoadout, WORN_WEAPONS } from "./tf-loadout-store";

const HATS = [30_001, 30_002, 30_003];

describe("Worn weapons from the game", () => {
	test("every wearable weapon in TF2's schema is known, with its variants", () => {
		const wearables = WEAPONS.filter((weapon) =>
			weapon.itemClass.startsWith("tf_wearable")
		);
		expect(wearables.length).toBeGreaterThanOrEqual(9);
		for (const weapon of wearables) {
			for (const defindex of [weapon.defindex, ...weapon.variants]) {
				expect(WORN_WEAPONS.get(defindex)).toEqual(weapon.classSlots);
			}
		}
		// The shields and boots players reported on the Loadout.
		for (const defindex of [131, 406, 1099, 1144, 405, 608, 57, 133]) {
			expect(WORN_WEAPONS.has(defindex)).toBe(true);
		}
	});

	test("each sits in its weapon position next to three hats", () => {
		for (const [defindex, slots] of WORN_WEAPONS) {
			for (const [classId, position] of Object.entries(slots)) {
				const worn = gameClassLoadout({
					classId: classId as TfClassId,
					items: [
						{ defindex, quality: 6, slot: -1 },
						...HATS.map((hat) => ({ defindex: hat, quality: 6, slot: -1 })),
					],
				});
				expect(worn.find((item) => item.defindex === defindex)?.position).toBe(
					position
				);
				expect(
					worn
						.filter((item) => HATS.includes(item.defindex))
						.map((item) => item.position)
				).toEqual(["head", "misc", "misc2"]);
			}
		}
	});
});
