import { describe, expect, test } from "bun:test";

import { TF_CLASS_IDS, type TfPosition } from "@renown/game-data";

import { LOBBY_TAUNTS } from "@/components/lobby/taunts";
import { catalogOf } from "@/lib/tf-stage-renown/real-assets";

import {
	HIDING_TAUNTS,
	holdsAsStock,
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
		expect(
			TF_CLASS_IDS.filter((cls) => !tauntKeepsWeapon(file, cls, true))
		).toEqual(["soldier", "engineer"]);
	});

	test("taunt items put it away; a class model's own clip keeps it", () => {
		for (const taunt of LOBBY_TAUNTS.filter((one) => one.id !== "weapon")) {
			for (const cls of TF_CLASS_IDS) {
				expect(tauntKeepsWeapon(taunt.file, cls, true)).toBe(false);
			}
		}
		expect(tauntKeepsWeapon(undefined, "soldier", true)).toBe(true);
		expect(
			tauntKeepsWeapon("/assets/renown/taunts/heavy/new.glb", "heavy", true)
		).toBe(false);
		expect(
			tauntKeepsWeapon("/assets/renown/taunts/x/weapon.glb", "robot", true)
		).toBe(false);
	});

	test("the weapon taunt puts away a weapon not held as the stock one", () => {
		const file = "/assets/renown/taunts/{class}/weapon.glb";
		for (const cls of TF_CLASS_IDS) {
			expect(tauntKeepsWeapon(file, cls, false)).toBe(false);
		}
	});

	test("a weapon is held as the stock one when it stands in the stock pose", () => {
		const worn = (defindex: number, position: TfPosition) => ({
			defindex,
			position,
			quality: 6,
		});
		expect(holdsAsStock(catalogOf("demoman"), [])).toBe(true);
		expect(holdsAsStock(null, [])).toBe(true);
		// The Iron Bomber stands as the Grenade Launcher does.
		expect(holdsAsStock(catalogOf("demoman"), [worn(1151, "primary")])).toBe(
			true
		);
		// A Demoknight (Booties, Targe) holds the Eyelander in its own pose.
		expect(
			holdsAsStock(catalogOf("demoman"), [
				worn(405, "primary"),
				worn(131, "secondary"),
				worn(132, "melee"),
			])
		).toBe(false);
		// The Shortstop stands in the pistol's pose, not the Scattergun's.
		expect(holdsAsStock(catalogOf("scout"), [worn(220, "primary")])).toBe(
			false
		);
		expect(holdsAsStock(catalogOf("heavy"), [worn(850, "primary")])).toBe(true);
	});
});
