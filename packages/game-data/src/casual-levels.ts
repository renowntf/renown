// Casual Mode levels: the official XP table and grade bands Renown reuses
// for career rank and the season track.

export type CasualGrade =
	| "Civilian"
	| "Freelance"
	| "Mercenary"
	| "Commando"
	| "Assassin"
	| "Elite";

// The official Casual Mode table uses a different amount of XP per level in
// each 25-level grade band. Renown reuses those thresholds for career rank
// and the season level up to its cap of 100; it does not use a linear XP
// placeholder.
const CASUAL_LEVEL_XP_STEP_BY_LEVEL = [
	{ firstLevel: 2, lastLevel: 26, step: 750 },
	{ firstLevel: 27, lastLevel: 51, step: 1250 },
	{ firstLevel: 52, lastLevel: 76, step: 2000 },
	{ firstLevel: 77, lastLevel: 101, step: 3000 },
	{ firstLevel: 102, lastLevel: 126, step: 4500 },
	{ firstLevel: 127, lastLevel: 150, step: 7000 },
] as const;

const CASUAL_GRADE_BY_LEVEL: readonly {
	firstLevel: number;
	grade: CasualGrade;
	lastLevel: number;
}[] = [
	{ firstLevel: 1, grade: "Civilian", lastLevel: 25 },
	{ firstLevel: 26, grade: "Freelance", lastLevel: 50 },
	{ firstLevel: 51, grade: "Mercenary", lastLevel: 75 },
	{ firstLevel: 76, grade: "Commando", lastLevel: 100 },
	{ firstLevel: 101, grade: "Assassin", lastLevel: 125 },
	{ firstLevel: 126, grade: "Elite", lastLevel: 150 },
];

export const CASUAL_LEVEL_COUNT = 150;

export function casualXpRequiredForLevel(level: number): number {
	const safeLevel = Math.min(
		CASUAL_LEVEL_COUNT,
		Math.max(1, Math.floor(level))
	);
	let total = 0;
	for (let currentLevel = 2; currentLevel <= safeLevel; currentLevel++) {
		const band = CASUAL_LEVEL_XP_STEP_BY_LEVEL.find(
			(entry) =>
				currentLevel >= entry.firstLevel && currentLevel <= entry.lastLevel
		);
		if (!band) {
			throw new Error(`Casual XP band is missing for level ${currentLevel}`);
		}
		total += band.step;
	}
	return total;
}

export const CASUAL_LEVEL_XP: readonly number[] = Array.from(
	{ length: CASUAL_LEVEL_COUNT },
	(_, index) => casualXpRequiredForLevel(index + 1)
);

const CASUAL_XP_PER_TIER = casualXpRequiredForLevel(CASUAL_LEVEL_COUNT);

export interface CasualProgression {
	grade: CasualGrade;
	level: number;
	rank: number;
	tier: number;
	xp: number;
	xpForLevel: number;
	xpIntoLevel: number;
	xpToNext: number;
}

export function getCasualProgression(totalXp: number): CasualProgression {
	const xp = Number.isFinite(totalXp) ? Math.max(0, Math.floor(totalXp)) : 0;
	const tier = Math.min(
		8,
		Math.floor(Math.max(0, xp - 1) / CASUAL_XP_PER_TIER) + 1
	);
	const tierBaseXp = (tier - 1) * CASUAL_XP_PER_TIER;
	const tierXp = Math.min(CASUAL_XP_PER_TIER, Math.max(0, xp - tierBaseXp));
	let level = 1;
	for (
		let currentLevel = 1;
		currentLevel <= CASUAL_LEVEL_COUNT;
		currentLevel++
	) {
		if (casualXpRequiredForLevel(currentLevel) <= tierXp) {
			level = currentLevel;
		}
	}
	const grade =
		CASUAL_GRADE_BY_LEVEL.find(
			(entry) => level >= entry.firstLevel && level <= entry.lastLevel
		)?.grade ?? "Civilian";
	const xpForLevel = casualXpRequiredForLevel(level);
	const nextLevel = Math.min(CASUAL_LEVEL_COUNT, level + 1);
	const xpToNext = casualXpRequiredForLevel(nextLevel);
	return {
		grade,
		level,
		rank: (tier - 1) * CASUAL_LEVEL_COUNT + level,
		tier,
		xp,
		xpForLevel,
		xpIntoLevel: tierXp - xpForLevel,
		xpToNext,
	};
}

/**
 * The highest career level ever reached. The level starts at 1 again in every
 * tier, so from the second tier on it is 150. Goals for a level read this.
 */
export function bestCasualLevel(totalXp: number): number {
	const { level, tier } = getCasualProgression(totalXp);
	return tier > 1 ? CASUAL_LEVEL_COUNT : level;
}
