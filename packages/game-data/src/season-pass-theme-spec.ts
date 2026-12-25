// The shape of a season pass theme's content (season-pass-themes-*.ts), read
// by season-pass-build.ts. Internal to the pass: index.ts does not export it.

import type {
	BattlePassArt,
	BattlePassArtOrigin,
	BattlePassQuality,
	BattlePassRewardKind,
} from "./season-pass";

export interface ItemSpec {
	classes?: readonly string[];
	colors?: readonly string[];
	/**
	 * The catalog's own item this pays, such as a Smissmas contract reward or
	 * an item on the shelf. Without one the pass has its own item in the
	 * catalog (cosmetics/pass-items.ts), which needs a `look` or an `image`
	 * when the site draws its kind.
	 */
	cosmeticId?: string;
	detail?: string;
	image?: string;
	key: string;
	kind: BattlePassRewardKind;
	label: string;
	look?: string;
	origin?: BattlePassArtOrigin;
	quality?: BattlePassQuality;
}

export interface ThemeSpec {
	art: BattlePassArt;
	emotes: readonly string[];
	/** Level 9, 19, 29, 39, 49. */
	extras: readonly ItemSpec[];
	/** The last level, free column. */
	headline: readonly ItemSpec[];
	/** Level 10, 20, 30, 40. */
	milestones: readonly ItemSpec[];
	name: string;
	/** Level 5, 10, ... 50: art drawn for Renown only. */
	premium: readonly ItemSpec[];
	/** The quality of the theme's cosmetics. */
	quality: BattlePassQuality;
	/** Five each, one per ten levels of levels 1 to 50. */
	stamps: readonly string[];
	tagline: string;
	titles: readonly string[];
}

/** The origin of an item made from Valve's TF2 assets. */
export const tf2 = "tf2" as const;
