// Weapon mastery: every TF2 weapon a merc can equip (160 of them, from
// tf2-weapons.generated.ts) has a five-rank track, on top of class mastery.
// Each rank pays XP; Rank V gives the title "<weapon> Master". Mastering
// every weapon of a class gives "<Class> Quartermaster", and the number of
// weapons mastered gives four milestone titles. On the site, the weapon also
// wears TF2's Strange rank for its main count ("Hale's Own Direct Hit").
//
// Why not contracts: class mastery is 45 server contracts. Weapon mastery
// would be 800, and a game server tracks at most 512. So the game server
// counts a few fixed things per weapon (defindex) for each merc, reports the
// counts like the robot log does, and the API works the ranks out from the
// totals with the rules below. Nothing here is sold, and nothing changes
// combat: ranks only pay XP and titles.
//
// The rules are shared by the plugin (renown/weapons.inc), the API and the
// site. Keep this file the same in both worktrees.
//
// Split by concept: this file holds the roster (its types, the weapons and
// their lookups) and the ranks, titles and milestones; weapon-counters.ts
// what the game server counts; weapon-steps.ts each weapon's five steps;
// weapon-progress.ts where a merc stands; weapon-strikes.ts the ranks held
// and the news of a new one.

import type { MasteryClassId } from "./class-mastery";
import { TF2_WEAPONS } from "./tf2-weapons.generated";

// ---------- The roster's types (tools/weapon-roster.ts writes the data) ----------

export type Tf2WeaponSlot =
	| "primary"
	| "secondary"
	| "melee"
	| "pda"
	| "pda2"
	| "building";

/** One line of the item's tooltip, as TF2 colours it. */
export interface Tf2WeaponLine {
	text: string;
	tone: "negative" | "neutral" | "positive";
}

export interface Tf2Weapon {
	/** The slot each class carries it in (the Shotgun is in several). */
	classSlots: Readonly<Partial<Record<MasteryClassId, Tf2WeaponSlot>>>;
	classes: readonly MasteryClassId[];
	/** The item's own definition index in TF2's schema. */
	defindex: number;
	/** TF2's description, without em dashes. */
	description: string;
	/** Backpack icon on the site. */
	icon: string;
	/** Renown's id, from the name: "direct-hit". */
	id: string;
	itemClass: string;
	/** Attribute lines, as the item tooltip shows them. */
	lines: readonly Tf2WeaponLine[];
	/** World model in TF2's files. */
	model: string;
	name: string;
	/** The name a title uses: "Kunai", not "Conniver's Kunai". */
	shortName: string;
	/** The slot of its first class. */
	slot: Tf2WeaponSlot;
	/**
	 * Other definition indexes that count as this weapon: Festive, Botkiller,
	 * Upgradeable, war paint and promo copies, and reskins.
	 */
	variants: readonly number[];
}

/** A Strange rank: a count at or above `from` wears this name. */
export interface Tf2StrangeRank {
	from: number;
	name: string;
}

// ---------- The roster ----------

export const WEAPONS: readonly Tf2Weapon[] = TF2_WEAPONS;

const BY_ID = new Map(WEAPONS.map((weapon) => [weapon.id, weapon]));
const BY_DEFINDEX = new Map<number, Tf2Weapon>();
for (const weapon of WEAPONS) {
	BY_DEFINDEX.set(weapon.defindex, weapon);
	for (const variant of weapon.variants) {
		if (!BY_DEFINDEX.has(variant)) {
			BY_DEFINDEX.set(variant, weapon);
		}
	}
}

export function weaponById(id: string): Tf2Weapon | undefined {
	return BY_ID.get(id);
}

/**
 * The weapon an item definition index counts for: its own, or the one it is
 * a Festive, Botkiller, war paint or reskin copy of. Cosmetics and anything
 * else outside the roster give undefined.
 */
export function weaponForDefindex(defindex: number): Tf2Weapon | undefined {
	return BY_DEFINDEX.get(defindex);
}

/** Every definition index that counts for some weapon, for the plugin. */
export function masteredDefindexes(): number[] {
	return [...BY_DEFINDEX.keys()].sort((a, b) => a - b);
}

export function weaponsOfClass(classId: MasteryClassId): Tf2Weapon[] {
	return WEAPONS.filter((weapon) => weapon.classes.includes(classId));
}

// ---------- Ranks and rewards ----------

export interface WeaponRankDefinition {
	/** I to V. */
	numeral: string;
	/** The rank's name: "Trusted". */
	name: string;
	/** XP paid when the rank is reached. */
	xp: number;
}

export const WEAPON_RANKS: readonly WeaponRankDefinition[] = [
	{ name: "Issued", numeral: "I", xp: 100 },
	{ name: "Broken In", numeral: "II", xp: 200 },
	{ name: "Trusted", numeral: "III", xp: 300 },
	{ name: "Signature", numeral: "IV", xp: 400 },
	{ name: "Mastered", numeral: "V", xp: 1000 },
];

/** Rank V's title: "Kunai Master". */
export function weaponMasterTitle(weapon: Tf2Weapon): string {
	return `${weapon.shortName} Master`;
}

/** Mastering every weapon one class can carry. */
export const QUARTERMASTER_XP = 5000;
export function quartermasterTitle(classLabel: string): string {
	return `${classLabel} Quartermaster`;
}

export interface WeaponMilestone {
	/** Weapons at Rank V. */
	count: number;
	title: string;
	xp: number;
}

/** Titles for how many weapons are mastered; the last is all of them. */
export const WEAPON_MILESTONES: readonly WeaponMilestone[] = [
	{ count: 5, title: "Gunsmith", xp: 1000 },
	{ count: 25, title: "Armorer", xp: 2500 },
	{ count: 75, title: "Weapons Expert", xp: 5000 },
	{ count: WEAPONS.length, title: "Mann Co. Arsenal", xp: 10_000 },
];
