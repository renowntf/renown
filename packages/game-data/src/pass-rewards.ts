// The Duck Pass ladder and the season's free and premium reward track.
// Every reward is cosmetic.

import type { CosmeticItem } from "./cosmetics/types";
import {
	DEFAULT_SEASON,
	DEFAULT_SEASON_PARTS,
	type SeasonConfig,
} from "./season-config";
import { premiumColumnOf } from "./season-pass";

export interface DuckPassReward {
	ducksRequired: number;
	elite: boolean;
	level: number;
	reward: string;
}

export type PassRewardKind =
	| "aura"
	| "badge"
	| "banner"
	| "emote"
	| "sheen"
	| "title"
	| "trail";

export interface PassRewardItem {
	id: string;
	kind: PassRewardKind;
	label: string;
}

export interface SeasonPassReward {
	free: PassRewardItem;
	level: number;
	premium: PassRewardItem;
}

/**
 * A level of the track as the API serves it to every visitor: its premium
 * item only while the season shows the premium column.
 */
export type ShownSeasonPassReward = Omit<SeasonPassReward, "premium"> &
	Partial<Pick<SeasonPassReward, "premium">>;

/**
 * The track for the public snapshot. While the season's premiumColumn is
 * hidden (Renown Plus is not on sale), no premium item leaves the API.
 */
export function shownSeasonPassRewards(
	rewards: readonly SeasonPassReward[],
	season: Pick<SeasonConfig, "premiumColumn">
): ShownSeasonPassReward[] {
	if (premiumColumnOf(season) !== "hidden") {
		return [...rewards];
	}
	return rewards.map(({ free, level }) => ({ free, level }));
}

/** An item earned only from a season pass's premium column. */
function premiumPassItem(item: CosmeticItem): boolean {
	const { source } = item;
	return (
		source.kind === "earned" &&
		source.rule.type === "pass" &&
		source.rule.pass.endsWith("-premium")
	);
}

/**
 * The Locker catalog as the API serves it to every visitor. While the
 * season's premiumColumn is hidden (Renown Plus is not on sale), no item of
 * the premium column leaves the API, so no shelf, count or source line names
 * it.
 */
export function shownCosmeticCatalog(
	catalog: readonly CosmeticItem[],
	season: Pick<SeasonConfig, "premiumColumn">
): readonly CosmeticItem[] {
	return premiumColumnOf(season) === "hidden"
		? catalog.filter((item) => !premiumPassItem(item))
		: catalog;
}

export const DUCK_PASS_REWARDS: readonly DuckPassReward[] = [
	{ ducksRequired: 5, elite: false, level: 1, reward: "Duckling title" },
	{
		ducksRequired: 15,
		elite: true,
		level: 2,
		reward: "Elite Freelance weapon token",
	},
	{ ducksRequired: 30, elite: false, level: 3, reward: "Golden quack badge" },
	{
		ducksRequired: 50,
		elite: true,
		level: 4,
		reward: "Elite Commando class token",
	},
	{ ducksRequired: 75, elite: false, level: 5, reward: "Five-star banner" },
	{
		ducksRequired: 105,
		elite: true,
		level: 6,
		reward: "Elite weapon token choice",
	},
];

const PASS_REWARD_CATALOG: readonly {
	free: string;
	kind: PassRewardKind;
	premium: string;
}[] = [
	{ free: "Ready Up", kind: "title", premium: "Mission Control" },
	{ free: "Hello, Merc", kind: "emote", premium: "Thanks, Team" },
	{ free: "Foundry Route", kind: "banner", premium: "Invasion Route" },
	{ free: "Copper Trail", kind: "trail", premium: "Australium Trail" },
	{ free: "Signal Aura", kind: "aura", premium: "Portal Aura" },
	{ free: "Steel Sheen", kind: "sheen", premium: "Team Shine" },
];

/** The badge each track gives on every tenth level. */
const MILESTONE_BADGES = {
	free: "Casual badge",
	premium: "elite badge",
} as const;

/** One track's reward at a level: the catalog's item, or a milestone badge. */
function passTrackItem(
	track: "free" | "premium",
	level: number,
	catalog: (typeof PASS_REWARD_CATALOG)[number]
): PassRewardItem {
	const milestone = level % 10 === 0;
	return {
		id: `season-0-${track}-${level}`,
		kind: milestone ? "badge" : catalog.kind,
		label: milestone
			? `${DEFAULT_SEASON_PARTS.season} ${MILESTONE_BADGES[track]} · ${level}`
			: `${catalog[track]} · ${String(level).padStart(2, "0")}`,
	};
}

export const SEASON_PASS_REWARDS: readonly SeasonPassReward[] = Array.from(
	{ length: DEFAULT_SEASON.passLevels },
	(_, index) => {
		const level = index + 1;
		const catalog =
			PASS_REWARD_CATALOG[index % PASS_REWARD_CATALOG.length] ??
			PASS_REWARD_CATALOG[0];
		if (!catalog) {
			throw new Error("Season pass reward catalog cannot be empty");
		}
		return {
			free: passTrackItem("free", level, catalog),
			level,
			premium: passTrackItem("premium", level, catalog),
		};
	}
);
