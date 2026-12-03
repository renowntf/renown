// The season battle pass: fifty levels a season, one season a calendar month
// (Engineering's schedule, see season-schedule.ts in the effect worktree:
// season ids "season-N", labels such as "Season 4 · Smissmas 2026").
//
// Every season wears a theme and the theme picks the pass: the Foundry (the
// default), Scream Fortress (October), Smissmas (December) and Summer (June to
// August). The content is data: each theme lists its items and one plan lays
// them on the fifty levels, so every season of a theme has the same pass with
// its own reward ids (claims never carry over from one season to the next).
//
// Two columns:
// - free: everything earnable, including items made from Valve's TF2 assets
//   (hats, paints, sheens, noisemakers, poses). Earned only, never sold.
// - premium: only art drawn for Renown (banners, nameplates, frames, profile
//   effects, emotes). It would come with Renown Plus, which the owner has not
//   approved, so the column is shown greyed by default (`premiumColumn`).
//
// Nothing here changes combat and nothing is an XP or metal boost.
//
// Leveling pace (the assumption behind fifty levels):
// - The pass level is the season level, which follows the TF2 Casual curve
//   (750 XP a level up to 26, 1,250 a level from 27): level 50 is 48,750 XP.
// - MvM credits are XP. A merc in a full squad picks up a share of a mission's
//   6,000 to 9,000 credits and gets 10% support XP on the rest: about 2,000 to
//   2,500 XP a mission at 1x, about twice that while the weekly 2x bank runs
//   (3 daily contracts unlock it). Season contracts add 1,500 to 2,200 each.
// - Casual play, taken as two evenings a week with two missions each, is about
//   17 missions in a month: 40,000 XP at 1x alone, comfortably past 48,750
//   with the 2x bank or a few contracts. Level 50 is reachable in a month.
// - DEFAULT_SEASON.passLevels stays 100: that is the season level cap the
//   server and Admin use (172,000 XP, not a month of casual play). The pass
//   stops at 50 and ignores the levels above it.
//
// The pass is split by concept: this file holds the types, kinds and
// settings; season-pass-build.ts lays a theme on the fifty levels (themes in
// season-pass-themes-year.ts and season-pass-themes-events.ts);
// season-pass-dates.ts picks the season and its theme; season-pass-levels.ts
// holds the XP curve. These import only types from index.ts (and values from
// smissmas.ts, which itself imports only types), so index.ts can re-export
// them.

import type { SeasonConfig } from "./season-config";
import type { SeasonalThemeSetting } from "./seasonal-themes";

export const BATTLE_PASS_LEVELS = 50;

/** A milestone every ten levels; the last level holds the headline reward. */
export const BATTLE_PASS_MILESTONE_EVERY = 10;

export type BattlePassThemeId =
	| "foundry"
	| "scream-fortress"
	| "smissmas"
	| "summer";

export const BATTLE_PASS_THEME_IDS: readonly BattlePassThemeId[] = [
	"foundry",
	"scream-fortress",
	"smissmas",
	"summer",
];

export type BattlePassTrack = "free" | "premium";

/** The cosmetic kinds, one equip slot each (the site's CosmeticKind). */
export type BattlePassCosmeticKind =
	| "banner"
	| "frame"
	| "hat"
	| "nameplate"
	| "noisemaker"
	| "paint"
	| "pose"
	| "profileEffect"
	| "title"
	| "unusual";

export type BattlePassRewardKind =
	| BattlePassCosmeticKind
	/** A Collector's Book stamp. */
	| "stamp"
	/** A sticker drawn for Renown, for the lobby and squad chat. */
	| "emote"
	/** A killstreak sheen in the server: TF2's own effect. */
	| "sheen"
	/** A TF2 Casual badge shell. */
	| "casualBadge"
	/** Metal, counted in Scrap (`amount`). */
	| "metal"
	/** Contract Rerolls (`amount`). */
	| "contractReroll";

/** TF2 item qualities; the quality colours a reward's name. */
export type BattlePassQuality =
	| "collectors"
	| "genuine"
	| "haunted"
	| "strange"
	| "unique"
	| "unusual"
	| "vintage";

/** Who made the art: Renown, or Valve (TF2's own models, paints, sounds). */
export type BattlePassArtOrigin = "renown" | "tf2";

/**
 * Kinds that are TF2's own assets whoever lists them. They may only ever be
 * earned, so they never sit in the premium column.
 */
export const TF2_ASSET_REWARD_KINDS: readonly BattlePassRewardKind[] = [
	"casualBadge",
	"hat",
	"noisemaker",
	"paint",
	"pose",
	"sheen",
	"unusual",
];

/** The only kinds the premium column may hold: art drawn for Renown. */
export const PREMIUM_REWARD_KINDS: readonly BattlePassRewardKind[] = [
	"banner",
	"emote",
	"frame",
	"nameplate",
	"profileEffect",
];

/**
 * How the site shows the premium column.
 * - hidden: not at all.
 * - preview: greyed, "Comes with Renown Plus, not on sale yet".
 * - on: live; a merc with Renown Plus claims it.
 */
export type PremiumColumnMode = "hidden" | "on" | "preview";

export interface BattlePassSettings {
	premiumColumn: PremiumColumnMode;
}

/** Preview until the owner approves Renown Plus. */
export const DEFAULT_BATTLE_PASS_SETTINGS: BattlePassSettings = {
	premiumColumn: "preview",
};

export function isPremiumColumnMode(
	value: unknown
): value is PremiumColumnMode {
	return value === "hidden" || value === "on" || value === "preview";
}

export interface BattlePassReward {
	/** Unique within the season: "season-4-free-10-banner". */
	id: string;
	level: number;
	track: BattlePassTrack;
	kind: BattlePassRewardKind;
	/** The cosmetics catalog id, or null for metal, rerolls and the like. */
	cosmeticId: string | null;
	/** The look a preview draws: a frame, nameplate or profile effect id. */
	look?: string;
	/** paint: the colours in the can, first one on top. */
	colors?: readonly string[];
	/** A picture in public/, when there is one. */
	image?: string;
	/** hat: the classes that wear it; empty means every class. */
	classes?: readonly string[];
	/** metal: Scrap (3 = Reclaimed, 9 = Refined). contractReroll: how many. */
	amount?: number;
	label: string;
	/** One line: what it is. */
	detail: string;
	quality: BattlePassQuality;
	origin: BattlePassArtOrigin;
	/** On a milestone level (every tenth). */
	milestone: boolean;
	/** Part of the headline reward on the last level. */
	headline: boolean;
	/**
	 * The season the item is stamped with. Season items turn Vintage after
	 * their season. Null for things that do not age (metal, rerolls).
	 */
	season: string | null;
}

export interface BattlePassArt {
	background: string;
	character: string;
}

export interface BattlePassDefinition {
	seasonId: string;
	seasonNumber: number;
	theme: BattlePassThemeId;
	/** "Smissmas", "Scream Fortress", "The Foundry", "Summer". */
	name: string;
	/** "Season 4 · Smissmas 2026", the way the schedule labels seasons. */
	label: string;
	tagline: string;
	art: BattlePassArt;
	levels: number;
	/** First and last day of the season, UTC dates (YYYY-MM-DD). */
	startDate: string;
	endDate: string;
	rewards: readonly BattlePassReward[];
}

/** What `passForSeason` reads off a season. */
export type BattlePassSeason = Pick<
	SeasonConfig,
	"id" | "number" | "startDate"
> & {
	endDate?: string | null;
	label?: string;
	theme?: SeasonalThemeSetting;
};
