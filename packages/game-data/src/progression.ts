// A merc's levels, XP, Duck Pass and weekly boost, as the portal shows them.

import type { CasualGrade } from "./casual-levels";

export interface ProgressionSnapshot {
	bestWave: number;
	careerGrade: CasualGrade;
	careerLevel: number;
	careerRank: number;
	careerTier: number;
	careerXp: number;
	careerXpForLevel: number;
	careerXpToNext: number;
	duckPassLevel: number;
	duckPassMaxLevel: number;
	ducks: number;
	missionsCompleted: number;
	/**
	 * XP the website granted (daily duty, community goals, birthday cake)
	 * that no game server has paid yet. It is not in the levels or XP above:
	 * the merc's next game pays it into them.
	 */
	pendingXp: number;
	seasonGrade: CasualGrade;
	seasonLevel: number;
	seasonPassLevel: number;
	seasonPassLevelCount: number;
	seasonPassMaxLevel: number;
	seasonTier: number;
	seasonXp: number;
	seasonXpForLevel: number;
	seasonXpToNext: number;
	spellShards: number;
	teamSupportXp: number;
	timePlayedSeconds: number;
	weeklyBoostMultiplier: number;
	weeklyBoostUnlocked: boolean;
	weeklyBoostXpBank: number;
	weeklyBoostXpUsed: number;
	weeklyDailyStreak: number;
	weeklyDailyStreakGoal: number;
}

export const DEFAULT_PROGRESSION: ProgressionSnapshot = {
	bestWave: 0,
	careerGrade: "Civilian",
	careerLevel: 1,
	careerRank: 1,
	careerTier: 1,
	careerXp: 0,
	careerXpForLevel: 0,
	careerXpToNext: 750,
	duckPassLevel: 0,
	duckPassMaxLevel: 6,
	ducks: 0,
	missionsCompleted: 0,
	pendingXp: 0,
	seasonGrade: "Civilian",
	seasonLevel: 1,
	seasonPassLevel: 1,
	seasonPassLevelCount: 100,
	seasonPassMaxLevel: 100,
	seasonTier: 1,
	seasonXp: 0,
	seasonXpForLevel: 0,
	seasonXpToNext: 750,
	spellShards: 0,
	teamSupportXp: 0,
	timePlayedSeconds: 0,
	weeklyBoostMultiplier: 2,
	weeklyBoostUnlocked: false,
	weeklyBoostXpBank: 100_000,
	weeklyBoostXpUsed: 0,
	weeklyDailyStreak: 0,
	weeklyDailyStreakGoal: 3,
};
