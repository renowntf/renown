// The shape of a season pass theme's content (season-pass-themes-*.ts), read
// by season-pass-build.ts. Internal to the pass: index.ts does not export it.

import type {
	BattlePassArt,
	BattlePassArtOrigin,
	BattlePassQuality,
	BattlePassRewardKind,
} from "./season-pass";

export interface ItemSpec {
	key: string;
	kind: BattlePassRewardKind;
	label: string;
	detail?: string;
	quality?: BattlePassQuality;
	origin?: BattlePassArtOrigin;
	look?: string;
	colors?: readonly string[];
	image?: string;
	classes?: readonly string[];
	/** Reuse an id from another set, such as a Smissmas contract reward. */
	cosmeticId?: string;
}

export interface ThemeSpec {
	name: string;
	tagline: string;
	art: BattlePassArt;
	/** The quality of the theme's cosmetics. */
	quality: BattlePassQuality;
	/** Five each, one per ten levels. */
	stamps: readonly string[];
	titles: readonly string[];
	emotes: readonly string[];
	/** Level 9, 19, 29, 39, 49. */
	extras: readonly ItemSpec[];
	/** Level 10, 20, 30, 40. */
	milestones: readonly ItemSpec[];
	/** Level 50, free column. */
	headline: readonly ItemSpec[];
	/** Level 5, 10, ... 50: art drawn for Renown only. */
	premium: readonly ItemSpec[];
}

/** The origin of an item made from Valve's TF2 assets. */
export const tf2 = "tf2" as const;
