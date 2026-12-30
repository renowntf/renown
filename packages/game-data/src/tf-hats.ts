// The Catalog's hats as TF2 knows them, for the game server (the wearables a
// merc's look puts on them, apps/server cosmetics-in-game.ts) and for the site
// (the merc in 3D on a profile card).
//
// The numbers are TF2's own, read from items_game.txt: the item definition
// index, the player model, and whether the hat takes paint.

import { cosmeticItem } from "./cosmetics";
import type { CosmeticItem, CosmeticQuality } from "./cosmetics/types";
import { SANTA_HAT } from "./smissmas";

export interface Tf2Hat {
	/** TF2 item definition index. */
	defindex: number;
	/** The player model; %s is TF2's class name in model paths. */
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
	"hat-party-hat": hat(537, `${ITEMS}/all_class/bdayhat_%s.mdl`, true),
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

/** TF2's item quality numbers. */
export const TF2_ITEM_QUALITIES: Readonly<Record<CosmeticQuality, number>> = {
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

/** A paint item as TF2 colour numbers, [RED, BLU]; null for no paint. */
function tf2PaintOf(item: CosmeticItem | undefined): [number, number] | null {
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

/** The Catalog hat of a look as a TF2 item, in its paint. */
export interface CatalogHat {
	/** Renown class ids it is for; empty means every class. */
	classes: readonly string[];
	defindex: number;
	/** The player model; %s is TF2's class name in model paths. */
	model: string;
	/** Paint as TF2 colour numbers: [RED, BLU]. */
	paint?: [number, number];
	/** TF2 item quality number. */
	quality: number;
}

/** What a hat id and a paint id of a look are in TF2; null for no hat. */
export function catalogHat(
	hatId: string | undefined,
	paintId?: string
): CatalogHat | null {
	const item = cosmeticItem(hatId);
	const tf2 = item?.kind === "hat" ? TF2_HATS[item.id] : undefined;
	if (!(item && tf2)) {
		return null;
	}
	const paint = tf2.paintable ? tf2PaintOf(cosmeticItem(paintId)) : null;
	return {
		classes: item.classes ?? [],
		defindex: tf2.defindex,
		model: tf2.model,
		quality: TF2_ITEM_QUALITIES[item.quality],
		...(paint ? { paint } : {}),
	};
}
