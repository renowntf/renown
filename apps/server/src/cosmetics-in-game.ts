import {
	australiumGoldItems,
	australiumWeapon,
	catalogHat,
	type CosmeticLoadout,
	cosmeticItem,
	SHEEN_KILLSTREAK_TIER,
	sheenItems,
	sheenNumber,
	type WeaponSheens,
	weaponById,
} from "@renown/game-data";

// What a merc's Locker look is as TF2 items, for a game server.
//
// The plugin does not put the hat on the merc: it reads the weapons below,
// and the title and the paint for chat. The hat, its paint and the unusual
// effect show on the site only. The answer still says what they are in TF2's
// numbers (`inGame`).
//
// Only the hat slot is a TF2 item. The merc's paint colours that hat when
// TF2 lets it be painted, and their unusual effect belongs to it. The other
// slots (title and paint in chat, frame, backdrop, banner...) are site or
// chat only.
//
// Every hat here is one of Valve's own TF2 hats. These items are earned or
// bought with Australium bars earned in play, never sold for money, and
// cosmetic only.
//
// The merc's weapons wear two more looks (renown/weapon_looks.inc): the
// killstreak sheen in the sheen slot, on every weapon (or the one picked for
// a weapon, which wins on that weapon), and solid gold on
// each weapon the merc owns the Australium copy of. Both are attributes TF2
// itself reads, and neither changes what a weapon does.
//
// The hats' TF2 numbers are in game-data (tf-hats.ts): the site puts the same
// ones on the merc in 3D. Unusual effects are TF2's particle ids (attribute
// 134).

/** One wearable of the look, in TF2's numbers. */
export interface InGameItem {
	/** Renown class ids it is for; empty means every class. */
	classes: readonly string[];
	/** TF2 item definition index. */
	defindex: number;
	/** TF2 particle effect id (unusual), when the merc wears one. */
	effect?: number;
	/** The player model; %s is TF2's class name in model paths. */
	model?: string;
	/** Paint as TF2 colour numbers: [RED, BLU]. The same twice unless Team Spirit. */
	paint?: [number, number];
	/** TF2 item quality number. */
	quality: number;
}

/** Unusual effect name -> TF2 particle id (attribute_controlled_attached_particles). */
export const TF2_UNUSUAL_PARTICLES: Readonly<Record<string, number>> = {
	"Burning Flames": 13,
	"Circling TF Logo": 11,
	"Green Energy": 9,
	"Haunted Ghosts": 8,
	"Massed Flies": 12,
	"Nuts n' Bolts": 31,
	"Orbiting Planets": 32,
	"Party Confetti": 7,
	"Purple Energy": 10,
	"Scorching Flames": 14,
	Smoking: 35,
	"Stormy Storm": 29,
	Sunbeams: 17,
};

/**
 * The wearables of a look. No plugin puts them on yet. Give it a look already
 * checked against what the merc owns (cosmetics-store lookOf).
 */
export function inGameItems(look: CosmeticLoadout): InGameItem[] {
	const hat = catalogHat(look.hat, look.paint);
	if (!hat) {
		return [];
	}
	const wearable: InGameItem = { ...hat };
	const unusual = look.unusual ? cosmeticItem(look.unusual) : undefined;
	const effect =
		unusual?.kind === "unusual"
			? TF2_UNUSUAL_PARTICLES[unusual.name]
			: undefined;
	if (effect) {
		wearable.effect = effect;
	}
	return [wearable];
}

/** What the game server puts on a merc's weapons. */
export interface InGameWeapons {
	/**
	 * Item definitions that turn gold when the merc carries them: the ones
	 * TF2 gives a gold style (see AUSTRALIUM_WEAPONS). Sorted, no repeats.
	 */
	australium: number[];
	/** TF2's killstreak tier for every weapon; there only with a sheen. */
	killstreak?: number;
	/** TF2's sheen number, 1 to 7. */
	sheen?: number;
	/**
	 * The sheens picked for one weapon, which win over the two above. `items`
	 * are the weapon's item definitions, its copies too; there only when the
	 * merc has picked one.
	 */
	sheens?: { items: number[]; killstreak: number; sheen: number }[];
}

/**
 * The looks a merc's weapons wear in game: the equipped sheen, and every
 * Australium weapon worn (owned and not taken off). Give it a look and a list
 * already checked (cosmetics-store lookOf and wornWeaponsOf), and the sheens
 * picked for single weapons (weapon-sheens-store.ts weaponSheensOf).
 */
export function inGameWeapons(
	look: CosmeticLoadout,
	wornWeapons: readonly string[],
	weaponSheens: WeaponSheens = {}
): InGameWeapons {
	const gold = new Set<number>();
	for (const id of wornWeapons) {
		const weapon = australiumWeapon(id);
		if (weapon) {
			for (const defindex of australiumGoldItems(weapon)) {
				gold.add(defindex);
			}
		}
	}
	const weapons: InGameWeapons = {
		australium: [...gold].sort((a, b) => a - b),
	};
	const sheen = look.sheen ? cosmeticItem(look.sheen) : undefined;
	if (sheen?.kind === "sheen" && sheen.sheen) {
		weapons.killstreak = SHEEN_KILLSTREAK_TIER;
		weapons.sheen = sheen.sheen;
	}
	const picked = Object.entries(weaponSheens).flatMap(([weaponId, sheenId]) => {
		const weapon = weaponById(weaponId);
		const number = sheenNumber(sheenId);
		return weapon && number
			? [
					{
						items: sheenItems(weapon),
						killstreak: SHEEN_KILLSTREAK_TIER,
						sheen: number,
					},
				]
			: [];
	});
	if (picked.length > 0) {
		weapons.sheens = picked;
	}
	return weapons;
}
