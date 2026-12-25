// The season battle pass as the site reads it from the API. No markup and no
// requests here, so it can be tested on its own. The rules and the rewards
// live in season-pass.ts of @renown/game-data.
//
//   GET  /api/renown/season-pass        -> SeasonPassState
//   POST /api/renown/season-pass/claim  { rewardId } -> SeasonPassState
//
// The contract is a proposal for Engineering:
// apps/fumadocs/content/docs/season-pass.mdx. A malformed answer never
// reaches the screen: anything that is not a pass state reads as null.

import {
	type BattlePassDefinition,
	type BattlePassReward,
	type BattlePassThemeId,
	type BattlePassTrack,
	battlePassXpForLevel,
	isBattlePassThemeId,
	isPremiumColumnMode,
	MAX_PASS_LEVELS,
	type PremiumColumnMode,
} from "@renown/game-data";

import { isRecord } from "@/lib/api-read";
import type { SteamFeature } from "@/lib/steam-required";

export interface SeasonPassState {
	/** Reward ids already claimed this season. */
	claimed: readonly string[];
	/** The catalog ids of every pass item claimed, in any season. */
	items: readonly string[];
	/** 1 up to the most levels a pass can have; the sheet caps it at its pass's. */
	level: number;
	/** The merc has the premium column (Renown Plus). */
	premium: boolean;
	/** Optional: the API's own premium column setting. */
	premiumColumn: PremiumColumnMode | null;
	seasonId: string;
	/**
	 * False when the API says the account has no Steam: its claims would
	 * answer STEAM_REQUIRED, so the sheet offers none.
	 */
	steam: boolean;
	theme: BattlePassThemeId | null;
	/** The merc's season XP total. */
	xp: number;
	/** XP still needed for the next level; 0 at the last level. */
	xpToNext: number;
}

function whole(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.floor(value))
		: null;
}

/** A pass state from the API, or null for anything else. */
export function parseSeasonPassState(value: unknown): SeasonPassState | null {
	if (!isRecord(value)) {
		return null;
	}
	const seasonId =
		typeof value.seasonId === "string" && value.seasonId.trim()
			? value.seasonId.trim()
			: null;
	const level = whole(value.level);
	if (!seasonId || level === null) {
		return null;
	}
	const claimed = Array.isArray(value.claimed)
		? [
				...new Set(
					value.claimed.filter(
						(id): id is string => typeof id === "string" && id.length > 0
					)
				),
			].slice(0, 500)
		: [];
	const items = Array.isArray(value.items)
		? value.items.flatMap((item: unknown) =>
				isRecord(item) && typeof item.cosmeticId === "string"
					? [item.cosmeticId]
					: []
			)
		: [];
	const safeLevel = Math.min(MAX_PASS_LEVELS, Math.max(1, level));
	const xp = whole(value.xp) ?? battlePassXpForLevel(safeLevel);
	const xpToNext = Math.min(
		whole(value.xpToNext) ?? 0,
		levelStep(safeLevel, MAX_PASS_LEVELS)
	);
	return {
		claimed,
		items: [...new Set(items)],
		level: safeLevel,
		premium: value.premium === true,
		premiumColumn: isPremiumColumnMode(value.premiumColumn)
			? value.premiumColumn
			: null,
		seasonId,
		steam: value.steam !== false,
		theme: isBattlePassThemeId(value.theme) ? value.theme : null,
		xp,
		xpToNext,
	};
}

/**
 * The Steam feature the pass answer says the account lacks ("season-pass"
 * when it has no Steam), else null: the sheet then offers no claim at all.
 */
export function passSteamFeature(
	state: Pick<SeasonPassState, "steam"> | null
): SteamFeature | null {
	return state && !state.steam ? "season-pass" : null;
}

/**
 * XP a level takes, from that level to the next; 0 at the last level of a
 * pass of `levels` levels.
 */
export function levelStep(level: number, levels: number): number {
	if (level >= levels) {
		return 0;
	}
	return battlePassXpForLevel(level + 1) - battlePassXpForLevel(level);
}

/** Where a reward stands for this merc. */
export type RewardState =
	/** Claimed already. */
	| "claimed"
	/** Level reached, ready to claim. */
	| "earned"
	/** Level not reached yet. */
	| "locked"
	/** Premium column the merc does not have, or not on sale. */
	| "plus";

export function rewardState(
	reward: Pick<BattlePassReward, "id" | "level" | "track">,
	level: number | null,
	claimed: ReadonlySet<string>,
	premiumOpen: boolean
): RewardState {
	if (claimed.has(reward.id)) {
		return "claimed";
	}
	if (reward.track === "premium" && !premiumOpen) {
		return "plus";
	}
	return level !== null && reward.level <= level ? "earned" : "locked";
}

/** One cell's state from its rewards: earned beats claimed beats locked. */
export function cellState(states: readonly RewardState[]): RewardState {
	if (states.includes("earned")) {
		return "earned";
	}
	if (states.length > 0 && states.every((state) => state === "claimed")) {
		return "claimed";
	}
	if (states.includes("plus")) {
		return "plus";
	}
	return states.includes("claimed") ? "claimed" : "locked";
}

/** The rewards of one level and column, the main item first. */
export function cellRewards(
	pass: Pick<BattlePassDefinition, "rewards">,
	level: number,
	track: BattlePassTrack
): BattlePassReward[] {
	return pass.rewards
		.filter((reward) => reward.level === level && reward.track === track)
		.sort(
			(a, b) =>
				Number(a.kind === "bars" || a.kind === "contractReroll") -
				Number(b.kind === "bars" || b.kind === "contractReroll")
		);
}

/** What kind of thing a reward is, for people. */
export const BATTLE_PASS_KIND_NAMES: Readonly<
	Record<BattlePassReward["kind"], string>
> = {
	banner: "Banner",
	bars: "Australium bars",
	casualBadge: "Casual badge",
	contractReroll: "Contract Reroll",
	emote: "Emote",
	frame: "Avatar frame",
	hat: "Hat",
	nameplate: "Nameplate",
	noisemaker: "Noisemaker",
	paint: "Name paint",
	pose: "Pose",
	profileEffect: "Profile effect",
	sheen: "Killstreak sheen",
	stamp: "Collector's stamp",
	title: "Title",
	unusual: "Unusual effect",
};

/** "12 days left", "Last day", "Season over". */
export function daysLeftLabel(days: number): string {
	if (days <= 0) {
		return "Season over";
	}
	if (days === 1) {
		return "Last day";
	}
	return `${days} days left`;
}
