import { getCasualProgression } from "@renown/game-data";

import type { RenownSyncPayload } from "../renown-sync-schema";

/**
 * The `xp` block of a sync, as the plugin builds it from the XP curve: career
 * and season XP with the level data the API checks them against.
 */
export function syncXp(
	careerXp: number,
	seasonXp = 0
): RenownSyncPayload["xp"] {
	const career = getCasualProgression(careerXp);
	const season = getCasualProgression(seasonXp);
	return {
		career: careerXp,
		careerGrade: career.grade,
		careerLevel: career.level,
		careerRank: career.rank,
		careerTier: career.tier,
		careerXpForLevel: career.xpForLevel,
		careerXpToNext: career.xpToNext,
		season: seasonXp,
		seasonGrade: season.grade,
		seasonLevel: Math.min(100, season.level),
		seasonPassLevel: Math.min(100, season.level),
		seasonTier: season.tier,
		seasonXpForLevel: season.xpForLevel,
		seasonXpToNext: season.xpToNext,
		spellShards: 0,
		teamSupport: 0,
		weeklyBoostBank: 100_000,
		weeklyBoostConsumed: 0,
		weeklyBoostUnlocked: false,
		weeklyDailyStreak: 0,
		weeklyDailyStreakGoal: 3,
	};
}

/** The `xp` block of a merc whose XP all came this season. */
export function seasonSyncXp(seasonXp: number): RenownSyncPayload["xp"] {
	return syncXp(seasonXp, seasonXp);
}

/** The `xp` block of a sync from a merc with no XP yet, at level one. */
export function startingXp(): RenownSyncPayload["xp"] {
	return syncXp(0);
}
