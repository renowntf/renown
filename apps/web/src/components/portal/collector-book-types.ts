// The shapes the Collector's Book is printed from: chapters of sets of items,
// and the faces an item can be drawn with.

import type {
	CollectorLevelState,
	HalloweenBoss,
	ServiceYearBadge,
	SmissmasEmblem,
} from "@renown/game-data";

import type { SoundId } from "../sound";
import type { BookMode } from "./collector-book-modes";
import type { RobotFile } from "./robot-dossier";

export type TokenInventory = Record<string, number>;

export type CosmeticChapterKind = "hat" | "paint" | "unusual";

export interface BookItem {
	/** The medal of a badge, drawn by its name. Otherwise `image`. */
	badge?: string;
	/** A Halloween boss: drawn as its portrait on a haunted plate. */
	boss?: Pick<HalloweenBoss, "gameId" | "targets">;
	/** A cosmetic from the Mann Co. Catalog: how to draw it. */
	cosmetic?: CosmeticFace;
	/** Its price in Australium bars, for cosmetics bought with bars. */
	cost?: number;
	/** How many the player holds, for items that stack. */
	count?: number;
	/** What the item is or does. */
	detail: string;
	/** How to get it. */
	how: string;
	id: string;
	image?: string;
	/** What kind of item: the grey line under the name. */
	kind: string;
	label: string;
	/** The game modes it comes from, for the chapter's mode filter. */
	modes?: readonly BookMode[];
	/** The item's number in its chapter. */
	number: number;
	owned: boolean;
	/** Collector points it is worth once collected. */
	points: number;
	progress?: { goal: number; value: number };
	/** The progress in words, such as "<count> of 250 robots". */
	progressText?: string;
	/** A robot: drawn as its wave bar icon, and opens its file. */
	robot?: RobotFile;
	/** A Years of service medal, drawn by its year. */
	service?: ServiceYearBadge;
	/** A Smissmas stamp: drawn with its contract's emblem. */
	smissmas?: SmissmasEmblem;
	sound: SoundId;
	/** A map stamp: drawn as a postage stamp instead of a picture. */
	stamp?: StampFace;
	/** A token's tier id: its mount burns hotter the higher the tier. */
	tier?: string;
	/** The colour of the name, as a TF2 quality or a token tier. */
	tone: string;
}

/** What a map stamp shows: its picture, its missions as perforations. */
export interface StampFace {
	/** Missions cleared on the map. */
	cleared: number;
	/** A Steam Workshop map: Community quality, and its maker's mark. */
	community: boolean;
	image: string;
	/** The map's makers, for the cancellation mark. */
	maker: string | null;
	mapLabel: string;
	/** Missions the map has. */
	missions: number;
	/** The merc's own map: Self-Made quality, with its sparkle. */
	own?: boolean;
}

/** A column of the token page: one class or weapon slot, its four tiers. */
export interface TokenColumn {
	/** A class column: its class, shown in place of an icon. */
	classId?: string;
	/** A weapon column: its slot's icon. */
	icon?: string;
	items: readonly BookItem[];
	label: string;
}

export interface BookSet {
	columns?: readonly TokenColumn[];
	id: string;
	items: readonly BookItem[];
	title: string;
}

/** A line of the key on the token page: a tier and where it comes from. */
export interface TierKey {
	color: string;
	from: string;
	label: string;
}

export interface BookChapter {
	blurb: string;
	/** A cosmetics chapter, read from the catalog. */
	cosmetic?: boolean;
	id: string;
	/** The key to the tiers, on the token page. */
	key?: readonly TierKey[];
	label: string;
	/** A line under the key. */
	note?: string;
	/** Lines under the blurb on the title page. */
	notes?: readonly string[];
	sets: readonly BookSet[];
}

/** How a cosmetic is drawn in its mount. */
export interface CosmeticFace {
	/** A hat with no picture: the class it is for. */
	classId?: string;
	/** paint: the colour, or "team" for Team Spirit. */
	color?: string;
	/** paint: the second colour of a two-colour one. */
	color2?: string;
	/** unusual: which effect. */
	effect?: string;
	kind: CosmeticChapterKind;
	/** paint: a slow shine, as Australium. */
	shine?: boolean;
}

/** A Hats, Paints or Unusuals chapter, before the catalog fills it. */
export interface CosmeticChapterSpec {
	blurb: string;
	id: string;
	kind: CosmeticChapterKind;
	label: string;
}

export interface CollectorBookData {
	chapters: readonly BookChapter[];
	collected: number;
	/** Collector points from everything collected, and the level they make. */
	level: CollectorLevelState;
	/** Collector points the whole Book is worth. */
	pointsTotal: number;
	total: number;
}
