import { beforeAll, describe, expect, test } from "bun:test";
import { australiums, type TfClassId } from "@renown/game-data";

import { parseItem } from "../cosmetics/parse-cosmetics";
import type { CosmeticItem } from "../cosmetics/types";
import { finishesFor, finishWord } from "./loadout-finishes-rules";
import type { WeaponBox, weaponBoxesFor as BoxesFor } from "./loadout-rules";

// The gold weapons a Loadout box offers: owned, of that class, in that slot.
// The catalog is the shared one, as the site reads it. Example merc only.

const CATALOG = australiums
	.map((entry) => parseItem(entry))
	.filter((item): item is CosmeticItem => item !== null);
const ALL = CATALOG.map((item) => item.id);

let weaponBoxesFor: typeof BoxesFor;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ weaponBoxesFor } = await import("./loadout-rules"));
}, 30_000);

function boxOf(classId: TfClassId, tf: WeaponBox["tf"]): WeaponBox {
	const box = weaponBoxesFor(classId).find((entry) => entry.tf === tf);
	if (!box) {
		throw new Error(`No ${tf} box for ${classId}`);
	}
	return box;
}

function offered(
	classId: TfClassId,
	tf: WeaponBox["tf"],
	owned: readonly string[] = ALL,
	weaponsOff: readonly string[] = []
) {
	return finishesFor(
		CATALOG,
		{ equipped: {}, owned, weaponsOff },
		classId,
		boxOf(classId, tf)
	).map(({ item, worn }) => [item.weapon, worn]);
}

describe("the gold weapons of a Loadout box", () => {
	test("a slot offers its own class's weapons only", () => {
		expect(offered("soldier", "primary")).toEqual([
			["rocket-launcher", true],
			["black-box", true],
		]);
		expect(offered("soldier", "melee")).toEqual([]);
		expect(offered("medic", "secondary")).toEqual([["medi-gun", true]]);
	});

	test("Spy's revolver box offers the Ambassador, his sapper box nothing", () => {
		expect(offered("spy", "secondary")).toEqual([["ambassador", true]]);
		expect(offered("spy", "building")).toEqual([]);
	});

	test("every Australium weapon has exactly one box", () => {
		const classes: TfClassId[] = [
			"scout",
			"soldier",
			"pyro",
			"demoman",
			"heavy",
			"engineer",
			"medic",
			"sniper",
			"spy",
		];
		const found = classes.flatMap((classId) =>
			weaponBoxesFor(classId).flatMap((box) =>
				offered(classId, box.tf).map(([weapon]) => String(weapon))
			)
		);
		expect(found.sort()).toEqual(
			CATALOG.map((item) => String(item.weapon)).sort()
		);
	});

	test("a weapon the merc does not own is never offered", () => {
		expect(offered("soldier", "primary", [])).toEqual([]);
		expect(offered("soldier", "primary", ["australium-black-box"])).toEqual([
			["black-box", true],
		]);
	});

	test("one taken off stays listed, off", () => {
		expect(
			offered("soldier", "primary", ALL, ["australium-black-box"])
		).toEqual([
			["rocket-launcher", true],
			["black-box", false],
		]);
	});

	test("the button says whether the slot has gold on", () => {
		const finishes = (weaponsOff: string[]) =>
			finishesFor(
				CATALOG,
				{ equipped: {}, owned: ALL, weaponsOff },
				"spy",
				boxOf("spy", "melee")
			);
		expect(finishWord(finishes([]))).toBe("Gold: on");
		expect(finishWord(finishes(["australium-knife"]))).toBe("Gold: off");
	});
});
