// The shapes of the cosmetics: slots, kinds, qualities, how an item is had,
// the item itself, a loadout and the API answers (cosmetics-api.mdx).

import type { TauntBarChoice } from "./taunts";

/**
 * The equip slots: one item in each, or nothing. "avatar" is the merc's
 * picture: empty is their Steam picture. "lobby" and "loading" are
 * the site's own backgrounds, behind the squad and while TF2 opens; the rest
 * are on the merc and their card.
 */
export const COSMETIC_SLOTS = [
	"paint",
	"title",
	"hat",
	"frame",
	"unusual",
	"profileEffect",
	"nameplate",
	"banner",
	"backdrop",
	"avatar",
	"noisemaker",
	"pose",
	"sheen",
	"lobby",
	"loading",
] as const;
export type CosmeticSlot = (typeof COSMETIC_SLOTS)[number];

/**
 * Every kind in the catalog. "model", "useful", "australium" and
 * "taunt" have no equip slot: an Australium weapon is gold whenever its owner
 * carries it, and taunts stand on the taunt bar (cosmetics/taunts.ts).
 */
export const COSMETIC_KINDS = [
	...COSMETIC_SLOTS,
	"model",
	"useful",
	"australium",
	"taunt",
] as const;
export type CosmeticKind = (typeof COSMETIC_KINDS)[number];

/** True for a kind that has an equip slot. */
export function isCosmeticSlot(kind: unknown): kind is CosmeticSlot {
	return (
		typeof kind === "string" &&
		(COSMETIC_SLOTS as readonly string[]).includes(kind)
	);
}

/** TF2 item qualities; the quality colours an item's name. */
export const COSMETIC_QUALITIES = [
	"unique",
	"vintage",
	"genuine",
	"strange",
	"haunted",
	"collectors",
	"unusual",
] as const;
export type CosmeticQuality = (typeof COSMETIC_QUALITIES)[number];

export const COSMETIC_QUALITY_COLORS: Readonly<
	Record<CosmeticQuality, string>
> = {
	collectors: "#AA0000",
	genuine: "#4D7455",
	haunted: "#38F3AB",
	strange: "#CF6A32",
	unique: "#FFD700",
	unusual: "#8650AC",
	vintage: "#476291",
};

/**
 * How the API knows an earned item is earned. The types in
 * AUTO_GRANTED_RULES are read from what the API already keeps and granted on
 * their own; the others wait for the data or an admin grant.
 */
export type CosmeticEarnRule =
	/** A class mastery rank struck; class "grand" is Grand Mercenary. */
	| { type: "classMastery"; class: string; rank: number }
	/** A weapon mastery rank struck, by the weapon's roster id. */
	| { type: "weaponMastery"; weapon: string; rank: number }
	/** A Collector level milestone reached. */
	| { type: "collectorLevel"; level: number }
	/** An achievement coin struck; tier 3 is Australium. */
	| { type: "achievement"; achievementId: string; tier: number }
	/** A contract completed on any Renown server (season medals, events). */
	| { type: "contract"; contractId: string }
	/** A reward grant the API gave (daily duty, birthdays), by item id. */
	| { type: "rewardGrant"; itemId: string }
	/** An early reward of the recruitment drive, by its id. */
	| { type: "recruitDrive"; reward: string }
	/** A career stat, the best any server reports. */
	| { type: "stat"; stat: string; count: number }
	| { type: "careerLevel"; level: number }
	/** A season pass level, in one season or any. */
	| { type: "seasonLevel"; level: number; seasonNumber?: number }
	/** A mission cleared with at least these stars, on a playlist or any. */
	| { type: "missionClear"; stars: number; playlist?: string }
	/** Played a mission in a season. */
	| { type: "playedSeason"; seasonNumber: number }
	/** Any one of these. */
	| { type: "anyOf"; rules: readonly CosmeticEarnRule[] }
	/** Not read by the API yet. */
	| { type: "event"; event: "scream-fortress" | "smissmas" | "launch" }
	| { type: "pass"; pass: string; level?: number }
	| { type: "leaderboard"; scope: "season"; top: number }
	| { type: "feat"; feat: string }
	/** A linked GitHub account with a merged pull request in renowntf/renown. */
	| { type: "contributor" }
	/** A linked Discord account boosting Renown's Discord server. */
	| { type: "discordBooster" };

/** The rule types the API grants on its own. */
export const AUTO_GRANTED_RULES: ReadonlySet<CosmeticEarnRule["type"]> =
	new Set([
		"achievement",
		"anyOf",
		"careerLevel",
		"classMastery",
		"collectorLevel",
		"contract",
		"contributor",
		"discordBooster",
		"missionClear",
		"playedSeason",
		"recruitDrive",
		"rewardGrant",
		"seasonLevel",
		"stat",
		"weaponMastery",
	]);

/** The Australium tier of an achievement coin. */
export const AUSTRALIUM_COIN_TIER = 3;

/** How an item is had: bought with Australium bars, earned by a feat, or
 * free. */
export type CosmeticSource =
	| { kind: "bars"; bars: number }
	| { kind: "earned"; how: string; rule: CosmeticEarnRule }
	| { kind: "free" };

/** A way play pays an item that is also on the catalog's shelf. */
export interface CosmeticAlsoEarned {
	how: string;
	rule: CosmeticEarnRule;
}

export interface CosmeticItem {
	/**
	 * A sold item that play pays too: the merc who meets the rule gets it
	 * without spending bars (killstreak sheens, Australium weapons).
	 */
	alsoEarned?: CosmeticAlsoEarned;
	/** One short line: what it is or what it does. */
	blurb: string;
	/** hat, avatar, model, australium and taunt: the classes it is for; empty means all. */
	classes?: readonly string[];
	/** paint and sheen: the colour; "team" follows RED/BLU. */
	color?: string;
	/** paint: a second colour, "#rrggbb": the second half of the name. */
	color2?: string;
	/** useful: a consumable, used up (many can be held). */
	consumable?: boolean;
	/** unusual / profileEffect / frame / nameplate / backdrop: the look drawn. */
	effect?: string;
	/** model / useful: a group in the catalog ("robot", "counter", ...). */
	group?: string;
	id: string;
	/** A picture in the site's public folder, such as a hat's backpack icon.
	 * lobby and loading: the background itself. */
	image?: string;
	kind: CosmeticKind;
	/** What it does not do, told before it is bought (australium). */
	limit?: string;
	name: string;
	quality: CosmeticQuality;
	/** useful: the item it upgrades (an animated pose needs its pose). */
	requires?: string;
	/** Season items turn Vintage after their season. */
	season?: string;
	/** sheen: TF2's sheen number, 1 to 7 ("killstreak idleeffect"). */
	sheen?: number;
	/** paint: a slow shine, as Australium. */
	shine?: boolean;
	/** noisemaker: a sound id on the site; without one it is not sold
	 * (silentNoisemaker). */
	sound?: string;
	source: CosmeticSource;
	/** useful group "counter": the career stat it shows. */
	stat?: string;
	/** australium: the weapon it turns gold, by its roster id. */
	weapon?: string;
}

/** A Noise Maker without a sound. It is not sold and not traded until it has
 * one; who owns it keeps it. */
export function silentNoisemaker(
	item: Pick<CosmeticItem, "kind" | "sound">
): boolean {
	return item.kind === "noisemaker" && !item.sound;
}

/** One item id in each slot, or nothing. The lobby and loading slots also
 * take the key of a background that is never sold (lobby-backgrounds.ts). */
export type CosmeticLoadout = Partial<Record<CosmeticSlot, string>> & {
	/** The merc's own words, only while they wear their custom title
	 * (cosmetics/titles-custom.ts). */
	titleText?: string;
};

/** GET /api/renown/cosmetics/me, and the buy and equip answers. */
export interface CosmeticsMe {
	/** Australium bars in the wallet. */
	bars: number;
	/** Title ids earned in play (mastery, Collector, coins, medals, duty...). */
	earnedTitles: readonly string[];
	equipped: CosmeticLoadout;
	/** Item ids owned: bought, earned, and every free item. */
	owned: readonly string[];
	/** Taunt items the merc has in their TF2 backpack, bought here or not. */
	steamTaunts?: readonly string[];
	/** Where the merc put their taunts; none until they first change it. */
	tauntBar?: TauntBarChoice;
	/** The words kept for the custom title, worn or not; null without any. */
	titleText: string | null;
	/** A sheen picked for one weapon: weapon roster id -> sheen item id. */
	weaponSheens: Readonly<Record<string, string>>;
	/** Owned Australium weapons taken off; every other owned one is worn. */
	weaponsOff: readonly string[];
}

export interface CosmeticsMeAnswer extends CosmeticsMe {
	steamId: string;
}

/** GET /api/renown/cosmetics/player/:steamId: the look only. */
export interface CosmeticsPlayerAnswer {
	equipped: CosmeticLoadout;
	steamId: string;
}

/** GET /api/renown/cosmetics/players?ids=a,b */
export interface CosmeticsPlayersAnswer {
	players: Record<string, CosmeticLoadout>;
}

/** Steam ids one players request may carry. */
export const COSMETIC_PLAYERS_MAX = 50;
