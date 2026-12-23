// The roster's ids without the roster: every page of the site has to know
// that a weapon exists and how many there are, few need its icon, words and
// model (tf2-weapons.generated.ts, some 20 KB of a phone's download).

import { TF2_WEAPON_IDS } from "./tf2-weapon-ids.generated";

/** Every weapon's id, in the roster's order. */
export const WEAPON_IDS = TF2_WEAPON_IDS;

const KNOWN: ReadonlySet<string> = new Set(WEAPON_IDS);

export function isWeaponId(value: unknown): value is string {
	return typeof value === "string" && KNOWN.has(value);
}
