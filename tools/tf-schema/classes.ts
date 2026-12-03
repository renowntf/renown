// The nine classes and their loadout slots, as the TF2 data tools read the
// item schema. The same order as TF_CLASS_IDS in packages/game-data; kept
// here because a generator must not load the package it writes.

/** Class ids as the site spells them, and as model file names spell them. */
export const TF_CLASSES = [
	["scout", "scout"],
	["soldier", "soldier"],
	["pyro", "pyro"],
	["demoman", "demo"],
	["heavy", "heavy"],
	["engineer", "engineer"],
	["medic", "medic"],
	["sniper", "sniper"],
	["spy", "spy"],
] as const;

export type ClassId = (typeof TF_CLASSES)[number][0];

export const CLASS_IDS: readonly ClassId[] = TF_CLASSES.map(([id]) => id);

/** The loadout slots that hold weapons, in loadout order. */
export const WEAPON_SLOTS = [
	"primary",
	"secondary",
	"melee",
	"pda",
	"pda2",
	"building",
] as const;

export type WeaponSlot = (typeof WEAPON_SLOTS)[number];

export function isWeaponSlot(slot: string): slot is WeaponSlot {
	return (WEAPON_SLOTS as readonly string[]).includes(slot);
}

/** The weapons a class holds with nothing equipped (TF2's stock items), by
 * definition index. */
export const STOCK_ITEMS: Readonly<
	Record<
		ClassId,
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
