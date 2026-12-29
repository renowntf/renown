// The weapon each killstreak sheen is shown on in the Locker and the Store.
// A TF2 killstreak kit belongs to one weapon, so each sheen gets its own:
// seven classes' signature guns, so a shelf of sheens reads as an armoury.

import type { TfClassId, TfClassLoadout } from "@renown/game-data";

const C_MODELS = "/assets/renown/tf/models/weapons/c_models";

export interface SheenWeapon {
	/** The class that holds it, for the merc of the Store's preview. */
	classId: TfClassId;
	/** TF2's item definition of the stock weapon: that class's primary. */
	defindex: number;
	/** The weapon's name, as TF2 writes it. */
	name: string;
	/** Its c_model, as tools/tf-loadout converts it. */
	url: string;
}

const weapon = (
	name: string,
	path: string,
	classId: TfClassId,
	defindex: number
): SheenWeapon => ({
	classId,
	defindex,
	name,
	url: `${C_MODELS}/${path}.glb`,
});

const SHOTGUN = weapon("Shotgun", "c_shotgun/c_shotgun", "engineer", 9);

/** By TF2's sheen number (attribute "killstreak idleeffect"). */
const BY_SHEEN: Readonly<Record<number, SheenWeapon>> = {
	1: weapon(
		"Rocket Launcher",
		"c_rocketlauncher/c_rocketlauncher",
		"soldier",
		18
	),
	2: weapon("Scattergun", "c_scattergun", "scout", 13),
	3: weapon("Flame Thrower", "c_flamethrower/c_flamethrower", "pyro", 21),
	4: weapon("Minigun", "c_minigun/c_minigun", "heavy", 15),
	5: weapon("Sniper Rifle", "c_sniperrifle/c_sniperrifle", "sniper", 14),
	6: weapon(
		"Grenade Launcher",
		"c_grenadelauncher/c_grenadelauncher",
		"demoman",
		19
	),
	7: SHOTGUN,
};

/** The weapon a sheen is shown on; the Shotgun when it has none. */
export function sheenWeapon(sheen: number | undefined): SheenWeapon {
	return BY_SHEEN[sheen ?? 0] ?? SHOTGUN;
}

/** TF2's killstreak tier of a Professional Killstreak weapon. */
const PROFESSIONAL = 3;
/** TF2's Unique quality, which a plain item has. */
const UNIQUE = 6;

/** A merc holding the sheen's weapon as a Professional Killstreak one. */
export function professionalLoadout(sheen: number | undefined): TfClassLoadout {
	return [
		{
			defindex: sheenWeapon(sheen).defindex,
			killstreak: PROFESSIONAL,
			position: "primary",
			quality: UNIQUE,
			...(sheen === undefined ? {} : { sheen }),
		},
	];
}
