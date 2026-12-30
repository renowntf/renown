// The season battle pass: one level per season level (the season config's
// `passLevels`, which Admin sets), one season a calendar month
// (Engineering's schedule, see season-schedule.ts in the effect worktree:
// season ids "season-N", labels such as "Season 4 · Smissmas 2026").
//
// Every season wears a theme and the theme picks the pass: the Foundry (the
// default), Scream Fortress (October), Smissmas (December) and Summer (June to
// August). The content is data: each theme lists its items for levels 1 to 50
// and one plan lays them on the pass, bars on the levels after 50 and the
// headline reward on the last level, so every season of a theme has the same
// pass with its own reward ids (claims never carry over between seasons).
//
// Two columns:
// - free: everything earnable, including items made from Valve's TF2 assets
//   (hats, paints, sheens, noisemakers, poses). Earned only, never sold.
// - premium: only art drawn for Renown (banners, nameplates, frames, profile
//   effects, emotes). It would come with Renown Plus, which is not on sale, so
//   the column is hidden unless the season config turns it on
//   (`premiumColumn`).
//
// Nothing here changes combat and nothing is an XP or bar boost.
//
// Leveling pace:
// - The pass level is the season level, which follows the TF2 Casual curve
//   (750 XP a level up to 26, 1,250 a level from 27): level 50 is 48,750 XP.
// - MvM credits are XP. A merc in a full squad picks up a share of a mission's
//   6,000 to 9,000 credits and gets 10% support XP on the rest: about 2,000 to
//   2,500 XP a mission at 1x, about twice that while the weekly 2x bank runs
//   (3 daily contracts unlock it). Season contracts add 1,500 to 2,200 each.
// - Kills, assists and time add about 530 to 700 XP a mission at 1x
//   (tunables-sections-play.ts; worked out in docs/internal/season-pass.md).
// - Casual play, taken as two evenings a week with two missions each, is about
//   17 missions in a month: 43,000 to 54,000 XP at 1x alone, past 48,750 with
//   the 2x bank or a few contracts. Level 50 is reachable in a month; the
//   levels after it are for the most active mercs.
// - The pass has as many levels as the season in force says (its
//   `passLevels`, the one source the API serves; `passLevelsOf`), so Today
//   and the pass agree. Nothing else names a pass length.
//
// The pass is split by concept: this file holds the types, kinds and
// settings; season-pass-build.ts lays a theme on the levels (themes in
// season-pass-themes-year.ts and season-pass-themes-events.ts);
// season-pass-dates.ts picks the season and its theme; season-pass-levels.ts
// holds the XP curve. These import only types from index.ts (and values from
// smissmas.ts, which itself imports only types), so index.ts can re-export
// them.

import { DEFAULT_SEASON, type SeasonConfig } from "./season-config";
import type { SeasonalThemeSetting } from "./seasonal-themes";

/**
 * The most levels a pass can have: every theme's plan fills this many, and
 * Admin's `passLevels` stops here. A cap, not the length of any pass.
 */
export const MAX_PASS_LEVELS = 100;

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
	/** Australium bars (`amount`). */
	| "bars"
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
 * How the site shows the premium column, the season config's `premiumColumn`.
 * - hidden: not at all, and no word of Renown Plus (the default: it is not
 *   on sale).
 * - on: live; a merc with Renown Plus claims it.
 * There is no in-between: a greyed column with a "not on sale" note is a
 * placeholder, so the old "preview" setting reads as hidden (CEO, 9 Dec 2026).
 */
export type PremiumColumnMode = "hidden" | "on";

export function isPremiumColumnMode(
	value: unknown
): value is PremiumColumnMode {
	return value === "hidden" || value === "on";
}

/**
 * The premium column of a season: its config's switch, hidden when the
 * config does not say. The API and the site both read it here.
 */
export function premiumColumnOf(season: {
	premiumColumn?: unknown;
}): PremiumColumnMode {
	return isPremiumColumnMode(season.premiumColumn)
		? season.premiumColumn
		: "hidden";
}

export interface BattlePassReward {
	/** bars: how many Australium bars. contractReroll: how many. */
	amount?: number;
	/** hat: the classes that wear it; empty means every class. */
	classes?: readonly string[];
	/** paint: the colours in the can, first one on top. */
	colors?: readonly string[];
	/** The cosmetics catalog id, or null for bars, rerolls and the like. */
	cosmeticId: string | null;
	/** One line: what it is. */
	detail: string;
	/** Part of the headline reward on the last level. */
	headline: boolean;
	/** Unique within the season: "season-4-free-10-banner". */
	id: string;
	/** A picture in public/, when there is one. */
	image?: string;
	kind: BattlePassRewardKind;
	label: string;
	level: number;
	/** The look a preview draws: a frame, nameplate or profile effect id. */
	look?: string;
	/** On a milestone level (every tenth). */
	milestone: boolean;
	origin: BattlePassArtOrigin;
	quality: BattlePassQuality;
	/**
	 * The season the item is stamped with. Season items turn Vintage after
	 * their season. Null for things that do not age (bars, rerolls).
	 */
	season: string | null;
	track: BattlePassTrack;
}

export interface BattlePassArt {
	background: string;
	character: string;
}

export interface BattlePassDefinition {
	art: BattlePassArt;
	endDate: string;
	/** "Season 4 · Smissmas 2026", the way the schedule labels seasons. */
	label: string;
	levels: number;
	/** "Smissmas", "Scream Fortress", "The Foundry", "Summer". */
	name: string;
	rewards: readonly BattlePassReward[];
	seasonId: string;
	seasonNumber: number;
	/** First and last day of the season, UTC dates (YYYY-MM-DD). */
	startDate: string;
	tagline: string;
	theme: BattlePassThemeId;
}

/** What `passForSeason` reads off a season. */
export type BattlePassSeason = Pick<
	SeasonConfig,
	"id" | "number" | "startDate"
> & {
	endDate?: string | null;
	label?: string;
	/** The season's levels (its config); DEFAULT_SEASON's when absent. */
	passLevels?: number;
	theme?: SeasonalThemeSetting;
};

/**
 * How many levels the pass of `season` has: the season config's, at most
 * MAX_PASS_LEVELS. A season that does not say has DEFAULT_SEASON's.
 */
export function passLevelsOf(season: { passLevels?: number }): number {
	const levels = season.passLevels;
	return typeof levels === "number" && Number.isInteger(levels) && levels >= 10
		? Math.min(levels, MAX_PASS_LEVELS)
		: Math.min(DEFAULT_SEASON.passLevels, MAX_PASS_LEVELS);
}
