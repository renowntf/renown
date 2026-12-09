import { describe, expect, test } from "bun:test";

import { TF_CLASS_IDS } from "@renown/game-data";

import { LOBBY_TAUNTS } from "@/components/lobby/taunts";

import {
	HIDING_TAUNTS,
	tauntKeepsWeapon,
	tauntName,
	WEAPON_TAUNT,
} from "./taunt-weapons";

describe("what a taunt does with the weapon", () => {
	test("every lobby taunt has its rule, and the rules no other taunt", () => {
		const names = LOBBY_TAUNTS.map((taunt) => tauntName(taunt.file));
		expect(names.filter((name) => name !== "weapon").sort()).toEqual(
			Object.keys(HIDING_TAUNTS).sort()
		);
		expect(names).toContain("weapon");
	});

	test("each class's weapon taunt says which hand, or that it is put away, and why", () => {
		expect(Object.keys(WEAPON_TAUNT).sort()).toEqual([...TF_CLASS_IDS].sort());
		for (const rule of Object.values(WEAPON_TAUNT)) {
			expect(rule.why.length).toBeGreaterThan(20);
		}
		for (const why of Object.values(HIDING_TAUNTS)) {
			expect(why.length).toBeGreaterThan(20);
		}
	});

	test("the weapon taunt keeps it for seven classes; the Soldier and Engineer put it away", () => {
		const file = "/assets/renown/taunts/{class}/weapon.glb";
		expect(TF_CLASS_IDS.filter((cls) => !tauntKeepsWeapon(file, cls))).toEqual([
			"soldier",
			"engineer",
		]);
	});

	test("taunt items put it away; a class model's own clip keeps it", () => {
		for (const taunt of LOBBY_TAUNTS.filter((one) => one.id !== "weapon")) {
			for (const cls of TF_CLASS_IDS) {
				expect(tauntKeepsWeapon(taunt.file, cls)).toBe(false);
			}
		}
		expect(tauntKeepsWeapon(undefined, "soldier")).toBe(true);
		expect(
			tauntKeepsWeapon("/assets/renown/taunts/heavy/new.glb", "heavy")
		).toBe(false);
		expect(
			tauntKeepsWeapon("/assets/renown/taunts/x/weapon.glb", "robot")
		).toBe(false);
	});
});
