// What TF2's item tooltip says about each weapon. Kept apart from the roster
// (weapon-mastery.ts), which every page of the site carries: these texts are
// more than half of it, and only a weapon someone opens shows them (#322).

import { TF2_WEAPON_TEXTS } from "./tf2-weapon-texts.generated";

/** One line of the item's tooltip, as TF2 colours it. */
export interface Tf2WeaponLine {
	text: string;
	tone: "negative" | "neutral" | "positive";
}

export interface Tf2WeaponText {
	/** TF2's description, without em dashes; "" when it has none. */
	description: string;
	/** The weapon's id in the roster. */
	id: string;
	/** Attribute lines, as the item tooltip shows them. */
	lines: readonly Tf2WeaponLine[];
}

const BY_ID = new Map(TF2_WEAPON_TEXTS.map((text) => [text.id, text]));

/** A weapon's item text, or undefined when TF2 says nothing about it. */
export function weaponText(id: string): Tf2WeaponText | undefined {
	return BY_ID.get(id);
}
