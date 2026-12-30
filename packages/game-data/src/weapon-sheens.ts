// A sheen picked for one weapon. A sheen in the Locker's sheen slot goes on
// every weapon the merc carries; a merc who owns more than one can also put
// one on a single weapon ("Mean Green on my Scattergun"), which wins over
// the slot. The wallet keeps that as weapon id -> sheen item id
// (apps/server weapon-sheens-store.ts).
//
// The rules here have no database and no React, so the API, the site and the
// dev mock share them: which weapons take a sheen, which roster weapon an
// item counts as in a class's hands, and what a class's loadout looks like
// with the sheens on. A killstreak kit the merc's own TF2 item has always
// stays: Renown never covers it, on the site or in game.

import { cosmeticItem } from "./cosmetics";
import type { TfClassId } from "./live-match";
import {
	sortByPosition,
	type TfLoadout,
	type TfPosition,
	type TfWornItem,
} from "./tf-loadout";
import {
	sharedMeleeDefindexes,
	stockMeleeOfClass,
	type Tf2Weapon,
	WEAPONS,
	weaponById,
	weaponForDefindex,
} from "./weapon-mastery";

/** The sheen of one weapon, by roster id: a sheen's item id. */
export type WeaponSheens = Readonly<Record<string, string>>;

/** The parts of a merc's Locker that decide a weapon's sheen. */
export interface SheenChoice {
	/** The sheen slot's item id: on every weapon without its own pick. */
	sheen?: string | null;
	weaponSheens: WeaponSheens;
}

/**
 * Item classes TF2 has no killstreak kit for, by how their name starts:
 * worn weapons (boots, shields), food and drink, jars, banners, parachutes,
 * jetpacks, and the Engineer's and Spy's tools.
 */
const NO_KIT = [
	"tf_wearable",
	"tf_weapon_buff_item",
	"tf_weapon_builder",
	"tf_weapon_invis",
	"tf_weapon_jar",
	"tf_weapon_lunchbox",
	"tf_weapon_parachute",
	"tf_weapon_pda",
	"tf_weapon_rocketpack",
	"tf_weapon_sapper",
] as const;

/** Whether a sheen can show on this weapon. */
export function takesSheen(weapon: Tf2Weapon): boolean {
	return !NO_KIT.some((start) => weapon.itemClass.startsWith(start));
}

/** The items a class holds when a weapon slot is empty, by TF2's definition
 * index. A Spy's revolver is his secondary; his sapper takes no sheen. */
export const STOCK_ITEMS: Readonly<
	Record<
		TfClassId,
		Readonly<Partial<Record<"melee" | "primary" | "secondary", number>>>
	>
> = {
	demoman: { melee: 1, primary: 19, secondary: 20 },
	engineer: { melee: 7, primary: 9, secondary: 22 },
	heavy: { melee: 5, primary: 15, secondary: 11 },
	medic: { melee: 8, primary: 17, secondary: 29 },
	pyro: { melee: 2, primary: 21, secondary: 12 },
	scout: { melee: 0, primary: 13, secondary: 23 },
	sniper: { melee: 3, primary: 14, secondary: 16 },
	soldier: { melee: 6, primary: 18, secondary: 10 },
	spy: { melee: 4, secondary: 24 },
};

const STOCK_IDS: ReadonlySet<string> = new Set(
	Object.values(STOCK_ITEMS)
		.flatMap((slots) => Object.values(slots))
		.flatMap((defindex) => weaponForDefindex(defindex)?.id ?? [])
);

/** A stock weapon, which every merc has. */
export function isStockWeapon(weapon: Tf2Weapon): boolean {
	return STOCK_IDS.has(weapon.id);
}

const SHARED: ReadonlySet<number> = new Set(sharedMeleeDefindexes());

/**
 * The roster weapon an item counts as in this class's hands: a melee weapon
 * that several classes hold (the Frying Pan) is the class's stock melee, as
 * for weapon mastery. Undefined for a cosmetic.
 */
export function weaponInHands(
	classId: TfClassId,
	defindex: number
): Tf2Weapon | undefined {
	return SHARED.has(defindex)
		? stockMeleeOfClass(classId)
		: weaponForDefindex(defindex);
}

/** Whether some class of this loadout carries the weapon. */
export function carriesWeapon(
	classes: TfLoadout["classes"],
	weaponId: string
): boolean {
	return Object.entries(classes).some(([classId, items]) =>
		items.some(
			(item) =>
				weaponInHands(classId as TfClassId, item.defindex)?.id === weaponId
		)
	);
}

/** Every item definition that wears a weapon's sheen in game: the weapon and
 * its copies. A shared melee is left out: the plugin turns it into the stock
 * melee of whoever holds it first. */
export function sheenItems(weapon: Tf2Weapon): number[] {
	return [...new Set([weapon.defindex, ...weapon.variants])]
		.filter((defindex) => !SHARED.has(defindex))
		.sort((a, b) => a - b);
}

/** TF2's number of a sheen item, 1 to 7; undefined for anything else. */
export function sheenNumber(itemId: unknown): number | undefined {
	const item = cosmeticItem(itemId);
	return item?.kind === "sheen" ? item.sheen : undefined;
}

/**
 * A stored or received map, with only what counts: a weapon that takes a
 * sheen, and a sheen in the catalog that the merc owns. In weapon id order,
 * so the same picks always read the same.
 */
export function cleanWeaponSheens(
	raw: unknown,
	owned: readonly string[]
): Record<string, string> {
	const clean: Record<string, string> = {};
	if (!(raw && typeof raw === "object")) {
		return clean;
	}
	for (const [weaponId, sheenId] of Object.entries(raw).sort(([a], [b]) =>
		a < b ? -1 : 1
	)) {
		const weapon = weaponById(weaponId);
		if (
			weapon &&
			takesSheen(weapon) &&
			typeof sheenId === "string" &&
			sheenNumber(sheenId) &&
			owned.includes(sheenId)
		) {
			clean[weapon.id] = sheenId;
		}
	}
	return clean;
}

/** The sheen a weapon wears: its own pick, else the slot's, else none. */
export function sheenOfWeapon(
	weapon: Tf2Weapon,
	{ sheen, weaponSheens }: SheenChoice
): number | undefined {
	return takesSheen(weapon)
		? (sheenNumber(weaponSheens[weapon.id]) ?? sheenNumber(sheen))
		: undefined;
}

/**
 * One class's items with the Renown sheens on, each as `renownSheen`. An item
 * with a killstreak kit of its own is left as it is. An empty weapon slot
 * whose stock weapon has a sheen gets that stock item, so the sheen shows.
 * With no sheen to show the list comes back unchanged.
 */
export function dressSheens(
	classId: TfClassId,
	items: readonly TfWornItem[],
	choice: SheenChoice
): TfWornItem[] {
	const dressed = items.map((item): TfWornItem => {
		const weapon = weaponInHands(classId, item.defindex);
		const sheen =
			weapon && !item.killstreak ? sheenOfWeapon(weapon, choice) : undefined;
		return sheen ? { ...item, renownSheen: sheen } : item;
	});
	for (const [position, defindex] of Object.entries(STOCK_ITEMS[classId])) {
		const weapon = weaponForDefindex(defindex);
		const sheen = weapon ? sheenOfWeapon(weapon, choice) : undefined;
		if (sheen && !dressed.some((item) => item.position === position)) {
			dressed.push({
				defindex,
				position: position as TfPosition,
				quality: 0,
				renownSheen: sheen,
			});
		}
	}
	return sortByPosition(dressed);
}

/** Every class of a loadout with the sheens on (dressSheens). A class with
 * nothing equipped is added only when a sheen shows on its stock weapons. */
export function dressSheensOfClasses(
	classes: TfLoadout["classes"],
	choice: SheenChoice
): TfLoadout["classes"] {
	const out: TfLoadout["classes"] = { ...classes };
	for (const classId of Object.keys(STOCK_ITEMS) as TfClassId[]) {
		const items = dressSheens(classId, classes[classId] ?? [], choice);
		if (items.length > 0) {
			out[classId] = items;
		}
	}
	return out;
}

/** The roster's weapons a sheen can go on, for tests and pickers. */
export const SHEEN_WEAPONS: readonly Tf2Weapon[] = WEAPONS.filter(takesSheen);
