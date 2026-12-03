// What the catalog tables are built with: item ids, sources, earn rules and
// the constants several tables share. Internal to cosmetics/.

import { METAL_RECLAIMED, METAL_REFINED } from "./metal";
import {
	AUSTRALIUM_COIN_TIER,
	type CosmeticEarnRule,
	type CosmeticItem,
	type CosmeticKind,
	type CosmeticQuality,
	type CosmeticSource,
} from "./types";

export const ICONS = "/assets/renown/cosmetics";
export const RECLAIMED = METAL_RECLAIMED;
export const REFINED = METAL_REFINED;

/** An id part from a name: "Mann Co. Cap" is "mann-co-cap". */
export function kebab(name: string): string {
	return name
		.toLowerCase()
		.replace(/['’.!]/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

export const metal = (scrap: number): CosmeticSource => ({
	kind: "metal",
	scrap,
});
export const earned = (
	how: string,
	rule: CosmeticEarnRule
): CosmeticSource => ({
	how,
	kind: "earned",
	rule,
});
export const free: CosmeticSource = { kind: "free" };

/** A contract completed: a season medal or an event contract. */
export const contract = (contractId: string): CosmeticEarnRule => ({
	contractId,
	type: "contract",
});
/** The Australium coin of an achievement. */
export const coin = (achievementId: string): CosmeticEarnRule => ({
	achievementId,
	tier: AUSTRALIUM_COIN_TIER,
	type: "achievement",
});
/** A reward grant the API gives by item id. */
export const grant = (itemId: string): CosmeticEarnRule => ({
	itemId,
	type: "rewardGrant",
});

export const FINISHER = contract("season-final-score");
export const TANK_MEDAL = contract("season-tank-buster");
export const BUSTER_MEDAL = contract("season-buster-duty");
export const SCREAM_FORTRESS: CosmeticEarnRule = {
	event: "scream-fortress",
	type: "event",
};
export const SMISSMAS: CosmeticEarnRule = { event: "smissmas", type: "event" };

/**
 * The Smissmas season (game-data smissmas.ts, site). The launch season,
 * Season 1, runs through Smissmas (DEFAULT_SEASON).
 */
export const SMISSMAS_SEASON_ID = "season-1";

/** The nine classes in TF2's order: id and label. */
export const MASTERY_CLASSES: readonly [string, string][] = [
	["scout", "Scout"],
	["soldier", "Soldier"],
	["pyro", "Pyro"],
	["demoman", "Demoman"],
	["heavy", "Heavy"],
	["engineer", "Engineer"],
	["medic", "Medic"],
	["sniper", "Sniper"],
	["spy", "Spy"],
];

/** A drawn look: effect id, name, blurb, quality, source, and its season. */
export type EffectRow = [
	string,
	string,
	string,
	CosmeticQuality,
	CosmeticSource,
	string?,
];

/** Items of a drawn look (frames, backdrops, profile effects), with ids
 * `<idPrefix>-<effect>`. */
export function effectItems(
	kind: CosmeticKind,
	idPrefix: string,
	rows: readonly EffectRow[]
): CosmeticItem[] {
	return rows.map(([effect, name, blurb, quality, source, season]) => ({
		blurb,
		effect,
		id: `${idPrefix}-${effect}`,
		kind,
		name,
		quality,
		source,
		...(season ? { season } : {}),
	}));
}
