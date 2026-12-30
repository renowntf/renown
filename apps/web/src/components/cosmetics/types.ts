// Cosmetics as the site sees them: the catalog, what a merc owns and wears,
// and the look a profile card draws. The design is in the docs
// (apps/fumadocs/content/docs/cosmetics.mdx). Engineering's shared catalog in
// @renown/game-data and the API answers replace the example data when they
// land; parse-cosmetics.ts is the one place that maps their shape to this one.
//
// Money rule: anything made from Valve's TF2 art or sounds is earned with
// Australium bars from play, never sold for money. Nothing here changes combat.

import { TF2_QUALITY_COLOURS, type TfClassId } from "@renown/game-data";

/** The equip slots: one item in each, or nothing. "avatar" is the merc as
 * their picture; empty is the Steam picture. The last two are the
 * site's own: the picture behind the home lobby and the loading screen. */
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
 * Every kind of item in the Locker: the slots, then the kinds with no slot.
 * An owned Australium weapon is on by itself, next to the others, until the
 * merc takes it off (CosmeticsMe.weaponsOff).
 */
export const COSMETIC_KINDS = [...COSMETIC_SLOTS, "australium"] as const;
export type CosmeticKind = (typeof COSMETIC_KINDS)[number];

/** True for a kind that has an equip slot. */
export function isCosmeticSlot(kind: unknown): kind is CosmeticSlot {
	return (
		typeof kind === "string" &&
		(COSMETIC_SLOTS as readonly string[]).includes(kind)
	);
}

/** TF2 item qualities; the quality colours an item's name. */
export type CosmeticQuality =
	| "unique"
	| "vintage"
	| "genuine"
	| "strange"
	| "haunted"
	| "collectors"
	| "unusual";

/** The unusual effects drawn in the browser. */
export const UNUSUAL_EFFECT_IDS = [
	"burning-flames",
	"scorching-flames",
	"circling-tf-logo",
	"sunbeams",
	"green-energy",
	"purple-energy",
	"confetti",
] as const;
export type UnusualEffectId = (typeof UNUSUAL_EFFECT_IDS)[number];

export const PROFILE_EFFECT_IDS = [
	"robot-invasion",
	"money-rain",
	"mann-co-stamp",
	"upgrade-station",
	"tank-wreck",
	"smissmas-snow",
	"scream-fortress-fog",
	"australium-rain",
	// Drawn for the season pass (game-data season-pass-themes-*.ts).
	"assembly-line",
	"summer-fireworks",
	// The third birthday crate (game-data cosmetics/keepsakes.ts).
	"birthday-balloons",
] as const;
export type ProfileEffectId = (typeof PROFILE_EFFECT_IDS)[number];

export const FRAME_IDS = [
	"casual-shell",
	"hazard",
	"stamp",
	"blueprint",
	"red-dossier",
	"australium",
	"merasmus",
	// Drawn for the season pass.
	"candy-cane",
	"tinsel-holly",
	"jack-o-lantern",
	"gear-train",
	"life-ring",
	"sunburst",
] as const;
export type FrameId = (typeof FRAME_IDS)[number];

export const NAMEPLATE_IDS = [
	"hazard",
	"mann-paper",
	"blueprint",
	"red-dossier",
	"gravel",
	"saxxy",
	// Drawn for the season pass.
	"wrapping-paper",
	"coffin-lid",
	"postcard",
	// Class mastery's final rewards (game-data cosmetics/card.ts).
	"scout-master",
	"soldier-master",
	"pyro-master",
	"demoman-master",
	"heavy-master",
	"engineer-master",
	"medic-master",
	"sniper-master",
	"spy-master",
	"grand-mercenary",
	// A whole birthday cake (game-data cosmetics/keepsakes.ts).
	"cake-day",
] as const;
export type NameplateId = (typeof NAMEPLATE_IDS)[number];

/**
 * Avatar backgrounds: a backdrop drawn right behind the framed avatar, so it
 * shows wherever the avatar does (lists, the party bar, cards). Drawn in CSS
 * by Renown, in TF2's colours; no Valve art.
 */
export const BACKDROP_IDS = [
	"red-rays",
	"blu-rays",
	"blueprint",
	"crate",
	"gravel",
	"wrapping-paper",
	"ectoplasm",
	"australium",
] as const;
export type BackdropId = (typeof BACKDROP_IDS)[number];

/** How an item is had: bought with Australium bars, or earned by a feat. */
export type CosmeticSource =
	| { kind: "bars"; bars: number }
	| { kind: "earned"; how: string }
	| { kind: "free" };

export interface CosmeticItem {
	/**
	 * A sold item that play pays too (killstreak sheens, Australium weapons):
	 * how a merc gets it without spending bars.
	 */
	alsoEarned?: { how: string };
	/** One short line: what it is or what it does. */
	blurb: string;
	/** hat, avatar and australium: the classes it is for; empty = all classes. */
	classes?: readonly string[];
	/** paint and sheen: the colour; "team" follows RED/BLU. */
	color?: string;
	/** paint: a second colour, "#rrggbb": the second half of the name. */
	color2?: string;
	/** unusual / profileEffect / frame / nameplate / backdrop: which look to draw. */
	effect?:
		| UnusualEffectId
		| ProfileEffectId
		| FrameId
		| NameplateId
		| BackdropId;
	id: string;
	/** A picture in public/, such as a hat's backpack icon. */
	image?: string;
	kind: CosmeticKind;
	/** What it does not do, told before it is bought (australium). */
	limit?: string;
	name: string;
	quality: CosmeticQuality;
	/** Season items turn Vintage after their season. */
	season?: string;
	/** sheen: TF2's sheen number, 1 to 7. */
	sheen?: number;
	/** paint: a slow shine, as Australium. */
	shine?: boolean;
	/** noisemaker: a sound id from components/sound.ts. */
	sound?: string;
	source: CosmeticSource;
	/** australium: the weapon it turns gold, by its roster id. */
	weapon?: string;
}

/** One item in each slot, or nothing. */
export type CosmeticLoadout = Partial<Record<CosmeticSlot, string>> & {
	/** The merc's own words, while they wear their custom title. */
	titleText?: string;
};

/** The item id worn in a kind's slot; a kind with no slot has none. */
export function wornId(
	loadout: CosmeticLoadout,
	kind: CosmeticKind
): string | undefined {
	return isCosmeticSlot(kind) ? loadout[kind] : undefined;
}

/** True when `item` is the one worn in its slot; an item with no slot never is. */
export function isWorn(
	loadout: CosmeticLoadout,
	item: Pick<CosmeticItem, "id" | "kind">
): boolean {
	return isCosmeticSlot(item.kind) && loadout[item.kind] === item.id;
}

export interface CosmeticsMe {
	/** Australium bars: one whole number. */
	bars: number;
	equipped: CosmeticLoadout;
	owned: readonly string[];
	/** Taunt items the merc has in their TF2 backpack, when Steam says. */
	steamTaunts?: readonly string[];
	/** The taunt bar the API keeps, as it came (use-taunt-bar.ts reads it). */
	tauntBar?: unknown;
	/** The words kept for the custom title, worn or not. */
	titleText?: string | null;
	/** The sheen picked for one weapon, by weapon id: a sheen's item id. It
	 * wins over the sheen slot, which is on every other weapon. */
	weaponSheens: Readonly<Record<string, string>>;
	/** Owned Australium weapons the merc took off. */
	weaponsOff: readonly string[];
}

/** Every item that gives the merc a taunt: owned here, or on Steam. */
export function tauntsOwned(
	me: Pick<CosmeticsMe, "owned" | "steamTaunts"> | null
): readonly string[] {
	return me?.steamTaunts?.length
		? [...me.owned, ...me.steamTaunts]
		: (me?.owned ?? []);
}

/** True when the merc wears `item`: the one in its slot, or an owned
 * Australium weapon they have not taken off. */
export function wearsItem(
	me: Pick<CosmeticsMe, "equipped" | "owned" | "weaponsOff">,
	item: Pick<CosmeticItem, "id" | "kind">
): boolean {
	return item.kind === "australium"
		? me.owned.includes(item.id) && !me.weaponsOff.includes(item.id)
		: isWorn(me.equipped, item);
}

/** The merc a player shows as their picture: the class, and what he wears
 * and strikes from the Catalog, by item id. */
export interface MercLook {
	classId: TfClassId;
	hat?: string;
	paint?: string;
	/** The pose as a public look has it: its animated upgrade when it moves. */
	pose?: string;
}

/** What a profile card needs to draw a merc. Everything optional. */
export interface CardLook {
	avatarUrl?: string | null;
	/** The avatar background, behind the frame. */
	backdrop?: BackdropId;
	/** Picture in public/ for the card header. */
	banner?: string;
	displayName: string;
	frame?: FrameId;
	/** Hat picture (backpack icon). */
	hatImage?: string;
	hatName?: string;
	/** The hat's quality: it colours and prefixes the item line. */
	hatQuality?: CosmeticQuality;
	/** Their merc as their picture, instead of the Steam one. */
	merc?: MercLook;
	/** A CSS colour, or "team" for Team Spirit. */
	nameColor?: string;
	/** A two-colour paint: the colour of the name's second half. */
	nameColor2?: string;
	nameplate?: NameplateId;
	nameShine?: boolean;
	profileEffect?: ProfileEffectId;
	steamId?: string;
	team?: "red" | "blu";
	title?: string;
	unusual?: UnusualEffectId;
}

/** Sizes the card draws at: a list row, the party bar, a full card. */
export type CardSize = "row" | "chip" | "card" | "hero";

/** Each quality as TF2 writes it before an item's name ("Genuine"). */
export const QUALITY_WORDS: Readonly<Record<CosmeticQuality, string>> = {
	collectors: "Collector's",
	genuine: "Genuine",
	haunted: "Haunted",
	strange: "Strange",
	unique: "Unique",
	unusual: "Unusual",
	vintage: "Vintage",
};

/** TF2s own quality colours, from game-datas one map (the wiki values). */
export const QUALITY_COLORS: Readonly<Record<CosmeticQuality, string>> = {
	collectors: TF2_QUALITY_COLOURS.collectors.toLowerCase(),
	genuine: TF2_QUALITY_COLOURS.genuine.toLowerCase(),
	haunted: TF2_QUALITY_COLOURS.haunted.toLowerCase(),
	strange: TF2_QUALITY_COLOURS.strange.toLowerCase(),
	unique: TF2_QUALITY_COLOURS.unique.toLowerCase(),
	unusual: TF2_QUALITY_COLOURS.unusual.toLowerCase(),
	vintage: TF2_QUALITY_COLOURS.vintage.toLowerCase(),
};

/**
 * The same qualities for text on the site's dark panels. TF2's own Genuine
 * green, Vintage blue and Collector's red are too dim to read there, so they
 * are lifted (the season pass sheet uses the same tints). On cream paper,
 * such as the Locker's detail card, they stand on a small dark plate
 * (.cos-quality, styles/cosmetics/name-paint.css).
 */
export const QUALITY_INK: Readonly<Record<CosmeticQuality, string>> = {
	collectors: "#c8423f",
	genuine: "#7db389",
	haunted: "#38f3ab",
	strange: "#cf6a32",
	unique: "#ffd700",
	unusual: "#a66bd0",
	vintage: "#7493c6",
};

/** Team Spirit paint: RED or BLU, following the merc's team. */
export const TEAM_PAINT: Readonly<Record<"red" | "blu", string>> = {
	blu: "#5885a2",
	red: "#b8383b",
};

/** The colour a name is drawn in: a paint, Team Spirit, or none. */
export function paintColorOf(
	look: Pick<CardLook, "nameColor" | "team">
): string | undefined {
	if (!look.nameColor) {
		return;
	}
	return look.nameColor === "team"
		? TEAM_PAINT[look.team ?? "red"]
		: look.nameColor;
}

/** The colour of a name's second half, or none for a one-colour paint. */
export function secondPaintOf(
	look: Pick<CardLook, "nameColor" | "nameColor2" | "nameShine">
): string | undefined {
	return look.nameColor && look.nameColor !== "team" && !look.nameShine
		? look.nameColor2
		: undefined;
}

/** A paint too light to read on cream paper, "#rrggbb". */
export function isLightPaint(color: string): boolean {
	const value = Number.parseInt(color.slice(1), 16);
	const red = Math.floor(value / 65_536) % 256;
	const green = Math.floor(value / 256) % 256;
	const blue = value % 256;
	return red * 0.299 + green * 0.587 + blue * 0.114 > 110;
}

export const UNUSUAL_EFFECT_NAMES: Readonly<Record<UnusualEffectId, string>> = {
	"burning-flames": "Burning Flames",
	"circling-tf-logo": "Circling TF Logo",
	confetti: "Party Confetti",
	"green-energy": "Green Energy",
	"purple-energy": "Purple Energy",
	"scorching-flames": "Scorching Flames",
	sunbeams: "Sunbeams",
};

export const KIND_LABELS: Readonly<Record<CosmeticKind, string>> = {
	australium: "Australium weapons",
	avatar: "Pictures",
	backdrop: "Avatar backgrounds",
	banner: "Banners",
	frame: "Frames",
	hat: "Hats",
	loading: "Loading screens",
	lobby: "Lobby backgrounds",
	nameplate: "Nameplates",
	noisemaker: "Noisemakers",
	paint: "Paint",
	pose: "Poses",
	profileEffect: "Profile effects",
	sheen: "Killstreak sheens",
	title: "Titles",
	unusual: "Unusual effects",
};
