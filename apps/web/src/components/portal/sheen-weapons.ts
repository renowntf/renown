// The weapon each killstreak sheen is shown on in the Locker and the Store.
// A TF2 killstreak kit belongs to one weapon, so each sheen gets its own:
// seven classes' signature guns, so a shelf of sheens reads as an armoury.

const C_MODELS = "/assets/renown/tf/models/weapons/c_models";

export interface SheenWeapon {
	/** The weapon's name, as TF2 writes it. */
	name: string;
	/** Its c_model, as tools/tf-loadout converts it. */
	url: string;
}

const weapon = (name: string, path: string): SheenWeapon => ({
	name,
	url: `${C_MODELS}/${path}.glb`,
});

const SHOTGUN = weapon("Shotgun", "c_shotgun/c_shotgun");

/** By TF2's sheen number (attribute "killstreak idleeffect"). */
const BY_SHEEN: Readonly<Record<number, SheenWeapon>> = {
	1: weapon("Rocket Launcher", "c_rocketlauncher/c_rocketlauncher"),
	2: weapon("Scattergun", "c_scattergun"),
	3: weapon("Flame Thrower", "c_flamethrower/c_flamethrower"),
	4: weapon("Minigun", "c_minigun/c_minigun"),
	5: weapon("Sniper Rifle", "c_sniperrifle/c_sniperrifle"),
	6: weapon("Grenade Launcher", "c_grenadelauncher/c_grenadelauncher"),
	7: SHOTGUN,
};

/** The weapon a sheen is shown on; the Shotgun when it has none. */
export function sheenWeapon(sheen: number | undefined): SheenWeapon {
	return BY_SHEEN[sheen ?? 0] ?? SHOTGUN;
}
