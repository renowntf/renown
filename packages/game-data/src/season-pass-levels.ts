// Season pass levels: the season XP each level needs, and where a season XP
// total stands.

import { MAX_PASS_LEVELS } from "./season-pass";

/**
 * Season XP needed to reach a pass level: the TF2 Casual curve the season
 * level uses (`casualXpRequiredForLevel` in index.ts), up to the most levels
 * a pass can have.
 */
export function battlePassXpForLevel(level: number): number {
	const safe = Math.min(MAX_PASS_LEVELS, Math.max(1, Math.floor(level)));
	const early = Math.min(safe, 26) - 1;
	const late = Math.max(0, safe - 26);
	return early * 750 + late * 1250;
}

export interface BattlePassProgress {
	level: number;
	/** XP the current level takes; 0 at the last level. */
	xpForLevel: number;
	/** XP earned inside the current level. */
	xpIntoLevel: number;
	/** XP still needed for the next level; 0 at the last level. */
	xpToNext: number;
}

/**
 * The pass level and the XP around it for a season XP total, on a pass of
 * `levels` levels (`passLevelsOf` the season).
 */
export function battlePassProgress(
	seasonXp: number,
	levels: number
): BattlePassProgress {
	const xp = Number.isFinite(seasonXp) ? Math.max(0, Math.floor(seasonXp)) : 0;
	const top = Math.min(MAX_PASS_LEVELS, Math.max(1, Math.floor(levels)));
	let level = 1;
	while (level < top && battlePassXpForLevel(level + 1) <= xp) {
		level += 1;
	}
	if (level === top) {
		return { level, xpForLevel: 0, xpIntoLevel: 0, xpToNext: 0 };
	}
	const floor = battlePassXpForLevel(level);
	const next = battlePassXpForLevel(level + 1);
	return {
		level,
		xpForLevel: next - floor,
		xpIntoLevel: xp - floor,
		xpToNext: next - xp,
	};
}
