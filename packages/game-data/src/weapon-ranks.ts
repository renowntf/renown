// Weapon mastery's ranks and rewards (weapon-mastery.ts): the five ranks'
// XP, a class's Quartermaster and the milestones for weapons mastered. Apart
// from the roster, so the admin tunables (tunables-sections-progression.ts),
// which every page has, do not bring all 160 weapons with them.

import { WEAPON_IDS } from "./weapon-ids";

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
	{ count: WEAPON_IDS.length, title: "Mann Co. Arsenal", xp: 10_000 },
];
