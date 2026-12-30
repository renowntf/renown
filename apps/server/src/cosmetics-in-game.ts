import {
	australiumGoldItems,
	australiumWeapon,
	type CosmeticItem,
	type CosmeticLoadout,
	type CosmeticQuality,
	cosmeticItem,
	SANTA_HAT,
	SHEEN_KILLSTREAK_TIER,
	sheenItems,
	sheenNumber,
	type WeaponSheens,
	weaponById,
} from "@renown/game-data";

// What a merc's Locker look puts on their merc in game (renown/equip.inc).
//
// Only the hat slot is a TF2 item. The merc's paint colours that hat when
// TF2 lets it be painted, and their unusual effect plays on it. The other
// slots (title and paint in chat, frame, backdrop, banner...) are site or
// chat only.
//
// Every hat here is one of Valve's own TF2 hats. These items are earned or
// bought with Australium bars earned in play, never sold for money,
// cosmetic only, and shown only on Renown servers.
//
// The merc's weapons wear two more looks (renown/weapon_looks.inc): the
// killstreak sheen in the sheen slot, on every weapon (or the one picked for
// a weapon, which wins on that weapon), and solid gold on
// each weapon the merc owns the Australium copy of. Both are attributes TF2
// itself reads, and neither changes what a weapon does.
//
// The numbers are TF2's own, read from items_game.txt: the item definition
// index, the player model (%s is the class, as TF2 names it in model paths),
// and whether the hat takes paint. Unusual effects are TF2's particle ids
// (attribute 134).

/** One wearable for the game server to put on the merc. */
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

interface Tf2Hat {
	defindex: number;
	model: string;
	paintable: boolean;
}

const hat = (defindex: number, model: string, paintable: boolean): Tf2Hat => ({
	defindex,
	model,
	paintable,
});

const ITEMS = "models/player/items";

/** Catalog hat id -> TF2's hat (items_game.txt). */
export const TF2_HATS: Readonly<Record<string, Tf2Hat>> = {
	[SANTA_HAT.id]: hat(SANTA_HAT.defindex, SANTA_HAT.model, true),
	"hat-backbiters-billycock": hat(108, `${ITEMS}/spy/derby_hat.mdl`, true),
	"hat-baseball-bills-sports-shine": hat(
		111,
		`${ITEMS}/scout/scout_nohat.mdl`,
		false
	),
	"hat-batters-helmet": hat(52, `${ITEMS}/scout/batter_helmet.mdl`, true),
	"hat-bonk-helm": hat(106, `${ITEMS}/scout/bonk_helmet.mdl`, true),
	"hat-brigade-helm": hat(105, `${ITEMS}/pyro/fireman_helmet.mdl`, true),
	"hat-engineers-cap": hat(
		95,
		`${ITEMS}/engineer/engineer_train_hat.mdl`,
		true
	),
	"hat-familiar-fez": hat(223, `${ITEMS}/spy/fez.mdl`, false),
	"hat-fancy-fedora": hat(55, `${ITEMS}/spy/spy_hat.mdl`, true),
	"hat-football-helmet": hat(49, `${ITEMS}/heavy/football_helmet.mdl`, true),
	"hat-glengarry-bonnet": hat(100, `${ITEMS}/demo/demo_scott.mdl`, true),
	"hat-hat-with-no-name": hat(
		631,
		"models/workshop/player/items/all_class/fwk_cowboyhat/fwk_cowboyhat_%s.mdl",
		true
	),
	"hat-killers-kabuto": hat(152, `${ITEMS}/soldier/soldier_samurai.mdl`, true),
	"hat-mann-co-cap": hat(261, `${ITEMS}/%s/%s_cap.mdl`, true),
	"hat-masters-yellow-belt": hat(
		110,
		`${ITEMS}/sniper/jarate_headband.mdl`,
		true
	),
	"hat-mining-light": hat(48, `${ITEMS}/engineer/mining_hat.mdl`, false),
	"hat-officers-ushanka": hat(96, `${ITEMS}/heavy/heavy_ushanka.mdl`, true),
	"hat-otolaryngologists-mirror": hat(
		104,
		`${ITEMS}/medic/medic_mirror.mdl`,
		false
	),
	"hat-professionals-panama": hat(109, `${ITEMS}/sniper/straw_hat.mdl`, false),
	"hat-prussian-pickelhaube": hat(50, `${ITEMS}/medic/medic_helmet.mdl`, true),
	"hat-pyros-beanie": hat(51, `${ITEMS}/pyro/pyro_hat.mdl`, true),
	"hat-respectless-rubber-glove": hat(
		102,
		`${ITEMS}/pyro/pyro_chicken.mdl`,
		true
	),
	"hat-scotsmans-stove-pipe": hat(120, `${ITEMS}/demo/top_hat.mdl`, true),
	"hat-stainless-pot": hat(98, `${ITEMS}/soldier/soldier_pot.mdl`, false),
	"hat-team-captain": hat(378, `${ITEMS}/%s/%s_officer.mdl`, false),
	"hat-texas-ten-gallon": hat(
		94,
		`${ITEMS}/engineer/engineer_cowboy_hat.mdl`,
		true
	),
	"hat-tipplers-tricorne": hat(179, `${ITEMS}/demo/demo_tricorne.mdl`, true),
	"hat-tough-guys-toque": hat(
		97,
		`${ITEMS}/heavy/heavy_stocking_cap.mdl`,
		true
	),
	"hat-towering-pillar-of-hats": hat(
		135,
		`${ITEMS}/%s/hat_first_nr.mdl`,
		false
	),
	"hat-trophy-belt": hat(53, `${ITEMS}/sniper/tooth_hat.mdl`, true),
	"hat-tyrants-helm": hat(99, `${ITEMS}/soldier/soldier_viking.mdl`, true),
	"hat-vintage-tyrolean": hat(101, `${ITEMS}/medic/medic_tyrolean.mdl`, true),
	"pass-scream-fortress-hat-ghastly-gibus": hat(
		584,
		`${ITEMS}/all_class/all_domination_%s.mdl`,
		true
	),
};

/** Unusual effect name -> TF2 particle id (attribute_controlled_attached_particles). */
export const TF2_UNUSUAL_PARTICLES: Readonly<Record<string, number>> = {
	"Burning Flames": 13,
	"Circling TF Logo": 11,
	"Green Energy": 9,
	"Haunted Ghosts": 8,
	"Massed Flies": 12,
	"Nuts n' Bolts": 31,
	"Orbiting Planets": 32,
	"Purple Energy": 10,
	"Scorching Flames": 14,
	Smoking: 35,
	"Stormy Storm": 29,
	Sunbeams: 17,
};

/** TF2's item quality numbers. */
export const TF2_QUALITIES: Readonly<Record<CosmeticQuality, number>> = {
	collectors: 14,
	genuine: 1,
	haunted: 13,
	strange: 11,
	unique: 6,
	unusual: 5,
	vintage: 3,
};

/** TF2 Team Spirit: RED and BLU. */
const TEAM_SPIRIT: [number, number] = [0xb8_38_3b, 0x58_85_a2];

/** A paint item as TF2 colour numbers, or null. */
function paintOf(item: CosmeticItem | undefined): [number, number] | null {
	if (item?.kind !== "paint" || !item.color) {
		return null;
	}
	if (item.color === "team") {
		return TEAM_SPIRIT;
	}
	const hex = /^#([0-9a-f]{6})$/i.exec(item.color);
	if (!hex?.[1]) {
		return null;
	}
	const value = Number.parseInt(hex[1], 16);
	return [value, value];
}

/**
 * The wearables a look puts on a merc in game. Give it a look already
 * checked against what the merc owns (cosmetics-store lookOf).
 */
export function inGameItems(look: CosmeticLoadout): InGameItem[] {
	const item = look.hat ? cosmeticItem(look.hat) : undefined;
	const tf2 = item?.kind === "hat" ? TF2_HATS[item.id] : undefined;
	if (!(item && tf2)) {
		return [];
	}
	const wearable: InGameItem = {
		classes: [...(item.classes ?? [])],
		defindex: tf2.defindex,
		model: tf2.model,
		quality: TF2_QUALITIES[item.quality],
	};
	const paint =
		tf2.paintable && look.paint ? paintOf(cosmeticItem(look.paint)) : null;
	if (paint) {
		wearable.paint = paint;
	}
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
