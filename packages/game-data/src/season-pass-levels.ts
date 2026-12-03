// Season pass levels: the season XP each of the fifty levels needs, and
// where a season XP total stands.

import { BATTLE_PASS_LEVELS } from "./season-pass";

/**
 * Season XP needed to reach a pass level: the TF2 Casual curve the season
 * level uses (`casualXpRequiredForLevel` in index.ts), up to level 50.
 */
export function battlePassXpForLevel(level: number): number {
	const safe = Math.min(BATTLE_PASS_LEVELS, Math.max(1, Math.floor(level)));
	const early = Math.min(safe, 26) - 1;
	const late = Math.max(0, safe - 26);
	return early * 750 + late * 1250;
}

export interface BattlePassProgress {
	level: number;
	/** XP earned inside the current level. */
	xpIntoLevel: number;
	/** XP the current level takes; 0 at the last level. */
	xpForLevel: number;
	/** XP still needed for the next level; 0 at the last level. */
	xpToNext: number;
}

/** The pass level and the XP around it for a season XP total. */
export function battlePassProgress(seasonXp: number): BattlePassProgress {
	const xp = Number.isFinite(seasonXp) ? Math.max(0, Math.floor(seasonXp)) : 0;
	let level = 1;
	while (level < BATTLE_PASS_LEVELS && battlePassXpForLevel(level + 1) <= xp) {
		level++;
	}
	if (level === BATTLE_PASS_LEVELS) {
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
