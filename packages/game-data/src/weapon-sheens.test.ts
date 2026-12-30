import { describe, expect, test } from "bun:test";

import { SHEEN_KILLSTREAK_TIER } from "./cosmetics";
import type { TfClassId } from "./live-match";
import type { TfWornItem } from "./tf-loadout";
import { weaponById, weaponForDefindex } from "./weapon-mastery";
import {
	carriesWeapon,
	cleanWeaponSheens,
	dressSheens,
	dressSheensOfClasses,
	isStockWeapon,
	SHEEN_WEAPONS,
	STOCK_ITEMS,
	sheenItems,
	sheenNumber,
	takesSheen,
	weaponInHands,
} from "./weapon-sheens";

// The sheens picked for one weapon. Example loadouts only.

const GREEN = "sheen-mean-green";
const ROD = "sheen-hot-rod";
const NONE = { sheen: null, weaponSheens: {} };

const worn = (
	defindex: number,
	position: TfWornItem["position"],
	extra: Partial<TfWornItem> = {}
): TfWornItem => ({ defindex, position, quality: 6, ...extra });

function takes(id: string): boolean {
	const weapon = weaponById(id);
	if (!weapon) {
		throw new Error(`no weapon ${id}`);
	}
	return takesSheen(weapon);
}

describe("which weapons take a sheen", () => {
	test("guns and melee do; what TF2 has no kit for does not", () => {
		expect(takes("scattergun")).toBe(true);
		expect(takes("knife")).toBe(true);
		expect(takes("wrangler")).toBe(true);
		for (const id of ["gunboats", "sandvich", "jarate", "invis-watch"]) {
			expect(takes(id)).toBe(false);
		}
		expect(SHEEN_WEAPONS.length).toBeGreaterThan(90);
	});

	test("every stock item is a weapon its class carries in that slot", () => {
		for (const [classId, slots] of Object.entries(STOCK_ITEMS)) {
			for (const [slot, defindex] of Object.entries(slots)) {
				const weapon = weaponForDefindex(defindex);
				// The roster has the Spy's revolver as his first gun; TF2's
				// loadout has it in the secondary place.
				const place =
					classId === "spy" && slot === "secondary" ? "primary" : slot;
				expect(weapon?.classSlots[classId as TfClassId]).toBe(
					place as "melee"
				);
				expect(weapon && isStockWeapon(weapon) && takesSheen(weapon)).toBe(
					true
				);
			}
		}
	});

	test("a shared melee counts as the stock melee of who holds it", () => {
		expect(weaponInHands("soldier", 264)?.id).toBe("shovel");
		expect(weaponInHands("scout", 264)?.id).toBe("bat");
		expect(weaponInHands("soldier", 205)?.id).toBe("rocket-launcher");
		expect(weaponInHands("soldier", 378)).toBeUndefined();
	});

	test("the items named to the game are the weapon and its own copies", () => {
		const shovel = weaponById("shovel");
		const items = shovel ? sheenItems(shovel) : [];
		expect(items).toContain(6);
		expect(items).toContain(196);
		// The Frying Pan is a Shovel only in a Soldier's hands.
		expect(items).not.toContain(264);
	});
});

describe("reading picks", () => {
	test("only a weapon that takes one, and an owned sheen, count", () => {
		expect(
			cleanWeaponSheens(
				{
					"no-such-weapon": GREEN,
					gunboats: GREEN,
					knife: null,
					"rocket-launcher": "australium-knife",
					scattergun: GREEN,
					shovel: ROD,
				},
				[GREEN]
			)
		).toEqual({ scattergun: GREEN });
		expect(cleanWeaponSheens(undefined, [GREEN])).toEqual({});
		expect(cleanWeaponSheens("scattergun", [GREEN])).toEqual({});
	});

	test("a sheen's number is TF2's; other items have none", () => {
		expect(sheenNumber(GREEN)).toBe(4);
		expect(sheenNumber(ROD)).toBe(7);
		expect(sheenNumber("hat-mann-co-cap")).toBeUndefined();
		expect(sheenNumber(null)).toBeUndefined();
		// The sheens are TF2's Specialized Killstreak.
		expect(SHEEN_KILLSTREAK_TIER).toBe(2);
	});

	test("a weapon is carried by whichever class wears it or a copy", () => {
		const classes = { soldier: [worn(228, "primary"), worn(264, "melee")] };
		expect(carriesWeapon(classes, "black-box")).toBe(true);
		expect(carriesWeapon(classes, "shovel")).toBe(true);
		expect(carriesWeapon(classes, "bat")).toBe(false);
	});
});

describe("a loadout with its sheens", () => {
	const items = [worn(228, "primary"), worn(133, "secondary")];

	test("no sheen changes nothing", () => {
		expect(dressSheens("soldier", items, NONE)).toEqual(items);
		expect(dressSheensOfClasses({ soldier: items }, NONE)).toEqual({
			soldier: items,
		});
	});

	test("the weapon's own pick wins over the slot's sheen", () => {
		expect(
			dressSheens("soldier", items, {
				sheen: ROD,
				weaponSheens: { "black-box": GREEN },
			})
		).toEqual([
			{ ...worn(228, "primary"), renownSheen: 4 },
			// The Gunboats take none.
			worn(133, "secondary"),
			{ defindex: 6, position: "melee", quality: 0, renownSheen: 7 },
		]);
	});

	test("the merc's own killstreak kit stays as it is", () => {
		const own = worn(205, "primary", { killstreak: 1 });
		expect(
			dressSheens("soldier", [own], {
				sheen: null,
				weaponSheens: { "rocket-launcher": GREEN },
			})
		).toEqual([own]);
	});

	test("one pick on a stock weapon adds that item to its class only", () => {
		expect(
			dressSheensOfClasses({}, { weaponSheens: { "rocket-launcher": GREEN } })
		).toEqual({
			soldier: [
				{ defindex: 18, position: "primary", quality: 0, renownSheen: 4 },
			],
		});
	});
});
