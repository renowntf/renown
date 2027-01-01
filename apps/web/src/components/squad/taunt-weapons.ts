// What a merc does with the weapon in his hands while he taunts on the
// lineup's stage (lineup-stage-taunts.ts): keep it, or put it away.
//
// The weapon is bonemerged as in TF2: dressed onto the class's own
// weapon_bone, a child of the right hand (bip_hand_R), so it moves as the
// taunt's animation moves that bone. A taunt keeps the weapon only when TF2
// shows it in that taunt and its animation keeps the bone in a hand; every
// other taunt puts it away, as TF2 does, and it comes back when the taunt
// ends.
//
// The weapon taunt (weapon.glb) is animated for the class's stock weapon: it
// moves weapon_bone where that weapon sits in his hands. A weapon that stands
// in another pose (a melee, a lunchbox, the Shortstop, a Demoknight's sword)
// rides that bone away from his palms, up to 57 cm off on 11 Dec 2026, so
// the taunt puts it away (lineup-stage-taunts.test.ts measures every one).
//
// Decided 9 Dec 2026 from the game's files (TF2 build 11278981: the class
// models' layer_taunt01, the Spy's secondary_taunt, and items_game.txt) and
// the TF2 wiki, by measuring each palm against the stock weapon over the
// whole of each taunt (lineup-stage-taunts.test.ts) and by looking.
//
// No React and no markup here.

import type { TfClassId, TfClassLoadout } from "@renown/game-data";

import type { ClassCatalog } from "@/lib/tf-stage/catalog";
import { mercOutfit } from "@/lib/tf-stage-renown/catalog";

/** The hand that holds the weapon through a class's weapon taunt. */
export type TauntHand = "both" | "left" | "right";

export interface WeaponTauntRule {
	/** The hand it stays in, or null when the taunt puts it away. */
	hand: TauntHand | null;
	why: string;
}

/**
 * Each class's own weapon taunt (weapon.glb: TF2's taunt with the primary,
 * the Spy's with his revolver), as TF2 plays it.
 */
export const WEAPON_TAUNT: Readonly<Record<TfClassId, WeaponTauntRule>> = {
	demoman: {
		hand: "right",
		why: "He keeps the Grenade Launcher in his right hand through the pelvic thrust.",
	},
	engineer: {
		hand: null,
		why: "In his jig both hands leave the Shotgun (up to 67 cm away) while the animation leaves it in the air, so it is put away.",
	},
	heavy: {
		hand: "both",
		why: "He cuddles Sasha to his cheek with both hands.",
	},
	medic: {
		hand: "left",
		why: "He holds the Syringe Gun in his left hand and snaps his glove with the right.",
	},
	pyro: {
		hand: "both",
		why: "The Pyro thrusts the Flame Thrower into the air with both hands.",
	},
	scout: {
		hand: "left",
		why: "He holds the Scattergun up in his left hand and slaps his thigh with the right.",
	},
	sniper: {
		hand: "right",
		why: "He holds the Sniper Rifle in his right hand and waves with the left.",
	},
	soldier: {
		hand: null,
		why: "Both his hands leave the Rocket Launcher while TF2's animation keeps it at his shoulder, 64 to 77 cm from either palm: it floats through his arm, so it is put away.",
	},
	spy: {
		hand: "right",
		why: "He keeps the Revolver in his right hand and brushes his suit with the left.",
	},
};

/**
 * Why every other lobby taunt puts the weapon away, by its file's name. They
 * are TF2's taunt items (item_slot "taunt" in items_game.txt), which play
 * with no weapon out; the wiki's patch notes fixed the ones that showed it
 * ("Fixed some of the partner taunts not properly hiding the weapons").
 */
const ITEM_TAUNT = "A taunt item: TF2 plays it with the weapon put away.";

export const HIDING_TAUNTS: Readonly<Record<string, string>> = {
	"battin-a-thousand": `${ITEM_TAUNT} Its bat is a taunt prop the lobby does not have.`,
	"bear-hug": ITEM_TAUNT,
	"boston-breakdance": ITEM_TAUNT,
	"buy-a-life": ITEM_TAUNT,
	carlton: ITEM_TAUNT,
	"commending-clap": ITEM_TAUNT,
	conga: ITEM_TAUNT,
	"critical-fail": ITEM_TAUNT,
	didgeridrongo: ITEM_TAUNT,
	"directors-vision": ITEM_TAUNT,
	"disco-fever": ITEM_TAUNT,
	"dueling-banjo": ITEM_TAUNT,
	"fist-bump": ITEM_TAUNT,
	"flippin-awesome": ITEM_TAUNT,
	"foul-play": ITEM_TAUNT,
	headcase: ITEM_TAUNT,
	"high-five": `${ITEM_TAUNT} The wiki: "Fixed The High Five! taunt not hiding the Engineer's weapon".`,
	"i-see-you": ITEM_TAUNT,
	"kazotsky-kick": ITEM_TAUNT,
	laugh:
		"Schadenfreude points and laughs with both hands: TF2 puts the weapon away.",
	mannrobics: ITEM_TAUNT,
	"meet-the-medic": ITEM_TAUNT,
	"mourning-mercs": ITEM_TAUNT,
	"neck-snap": ITEM_TAUNT,
	"no-sweat": ITEM_TAUNT,
	"proletariat-posedown": ITEM_TAUNT,
	"results-are-in": ITEM_TAUNT,
	"ring-king": ITEM_TAUNT,
	"rock-paper-scissors": ITEM_TAUNT,
	"russian-arms-race": ITEM_TAUNT,
	"scaredy-cat": ITEM_TAUNT,
	"sear-you-later": ITEM_TAUNT,
	"showrunners-spirit": ITEM_TAUNT,
	skullcracker: ITEM_TAUNT,
	"soldiers-requiem": ITEM_TAUNT,
	"square-dance": ITEM_TAUNT,
	"unleashed-rage": ITEM_TAUNT,
};

const GLB = /\.glb$/;

/** A taunt file's name: "/assets/renown/taunts/{class}/conga.glb" is "conga". */
export function tauntName(file: string): string {
	return (file.split("/").pop() ?? file).replace(GLB, "");
}

/**
 * True when the weapon in his hands stands in the pose of the class's stock
 * weapon (its anim slot, as the stage poses him): the weapon weapon.glb was
 * animated with. True without a catalog, when he holds nothing. `hold` is the
 * loadout slot he was told to hold, on a stage that has one.
 */
export function holdsAsStock(
	catalog: ClassCatalog | null,
	loadout: TfClassLoadout,
	hold?: string
): boolean {
	return (
		!catalog ||
		mercOutfit(catalog, loadout, { hold }).pose === mercOutfit(catalog, []).pose
	);
}

/**
 * True when the merc keeps the weapon in his hands while this taunt plays.
 * A clip of the class model's own (no file) keeps it; a taunt file this list
 * does not know puts it away, as most of TF2's taunts do. The weapon taunt
 * keeps it where TF2 does, and only a weapon held as the stock one
 * (`asStock`, holdsAsStock).
 */
export function tauntKeepsWeapon(
	file: string | undefined,
	classId: string,
	asStock: boolean
): boolean {
	if (!file) {
		return true;
	}
	if (tauntName(file) !== "weapon") {
		return false;
	}
	const rule = WEAPON_TAUNT[classId as TfClassId] as
		| WeaponTauntRule
		| undefined;
	return Boolean(rule?.hand) && asStock;
}
