// A Renown TF2 loadout, as the plugin and the Steam backpack report it,
// turned into what titan.tf's stage puts on and which weapon he holds.

import { describe, expect, test } from "bun:test";
import type { TfClassLoadout } from "@renown/game-data";

import { type ClassCatalog, canHold, mercOutfit } from "./catalog";

const demoman: ClassCatalog = {
	class: "demoman",
	items: {
		"1": { m: "weapons/c_models/c_bottle/c_bottle", n: "Bottle", s: "melee" },
		"19": {
			a: "secondary",
			m: "weapons/c_models/c_grenadelauncher/c_grenadelauncher",
			n: "Grenade Launcher",
			s: "primary",
		},
		"20": {
			a: "primary",
			m: "weapons/c_models/c_stickybomb_launcher/c_stickybomb_launcher",
			n: "Stickybomb Launcher",
			s: "secondary",
		},
		"200": {
			b: { hat: 1 },
			m: "player/items/demo/demo_hat",
			n: "Hat",
			s: "cosmetic",
			st: { "1": { m: "player/items/demo/demo_hat_style" } },
		},
		"405": {
			m: "player/items/demo/ali_babas_wee_booties",
			n: "Ali Baba's Wee Booties",
			s: "primary",
			w: 1,
		},
	},
	stock: { melee: 1, primary: 19, secondary: 20 },
	v: 1,
};

const worn = (
	defindex: number,
	position: TfClassLoadout[number]["position"],
	more: Partial<TfClassLoadout[number]> = {}
): TfClassLoadout[number] => ({ defindex, position, quality: 6, ...more });

const heldModel = (loadout: TfClassLoadout, hold?: string) =>
	mercOutfit(demoman, loadout, { hold }).items.find((item) => item.held)?.model;

describe("mercOutfit", () => {
	test("holds the primary unless told otherwise, stock filling empty slots", () => {
		const outfit = mercOutfit(demoman, []);
		expect(outfit.held).toBe("primary");
		expect(heldModel([])).toContain("c_grenadelauncher");
	});

	test("holds the weapon of the slot asked for", () => {
		expect(mercOutfit(demoman, [], { hold: "secondary" }).held).toBe(
			"secondary"
		);
		expect(heldModel([], "melee")).toContain("c_bottle");
	});

	test("stands in the held weapon's anim slot pose, as TF2 does", () => {
		expect(mercOutfit(demoman, []).pose).toBe("secondary");
		expect(mercOutfit(demoman, [], { hold: "secondary" }).pose).toBe("primary");
		expect(mercOutfit(demoman, [], { hold: "melee" }).pose).toBe("melee");
	});

	test("a worn primary (boots) is worn, and the secondary is held", () => {
		const outfit = mercOutfit(demoman, [worn(405, "primary")]);
		expect(outfit.held).toBe("secondary");
		expect(outfit.pose).toBe("primary");
		expect(outfit.items.map((item) => item.model)).toContain(
			"player/items/demo/ali_babas_wee_booties"
		);
	});

	test("keeps paint and style, and drops paint for a flat shadow", () => {
		const hat = worn(200, "head", { paint: 0xff_00_00, style: 1 });
		const painted = mercOutfit(demoman, [hat]).items.find(
			(item) => item.model === "player/items/demo/demo_hat_style"
		);
		expect(painted?.paint).toBe(0xff_00_00);
		expect(painted?.bodygroups).toEqual({ hat: 1 });
		const flat = mercOutfit(demoman, [hat], { paintless: true }).items;
		expect(flat.every((item) => item.paint === undefined)).toBe(true);
	});
});

describe("canHold", () => {
	test("answers for weapons he can hold, not for ones he wears", () => {
		expect(canHold(demoman, [], "secondary")).toBe(true);
		expect(canHold(demoman, [worn(405, "primary")], "primary")).toBe(false);
		expect(canHold(demoman, [], "pda")).toBe(false);
	});
});
