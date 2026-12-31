import { describe, expect, test } from "bun:test";

import { WEAPONS, weaponById, weaponText } from "../src/index";
import { TF2_WEAPON_TEXTS } from "../src/tf2-weapon-texts.generated";

const FLAT_PENALTY = /^-(\d+)% damage penalty$/i;

describe("weapon item texts", () => {
	test("each belongs to one weapon of the roster and says something", () => {
		const ids = TF2_WEAPON_TEXTS.map((text) => text.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const text of TF2_WEAPON_TEXTS) {
			expect(weaponById(text.id)).toBeDefined();
			expect(text.description || text.lines.length > 0).toBeTruthy();
		}
	});

	test("a weapon has its lines, a plain one has none", () => {
		expect(weaponText("force-a-nature")?.lines).toContainEqual({
			text: "-10% damage penalty",
			tone: "negative",
		});
		expect(weaponText("force-a-nature")?.description).toBe(
			"This weapon reloads its entire clip at once"
		);
		expect(weaponText("scattergun")).toBeUndefined();
	});

	test("the roster's damage penalty is the one in the tooltip (#226)", () => {
		for (const weapon of WEAPONS) {
			const [flat] = (weaponText(weapon.id)?.lines ?? [])
				.map((line) => FLAT_PENALTY.exec(line.text)?.[1])
				.filter((percent) => percent !== undefined);
			expect({ id: weapon.id, penalty: weapon.damagePenalty }).toEqual({
				id: weapon.id,
				penalty: flat === undefined ? undefined : Number(flat),
			});
		}
	});
});
