// TF2's Casual badge: which of Valve's parts a level wears, as the game puts
// them on (CCasualProgressionDesc::SetupBadgePanel in Valve's TF2 SDK), and
// the names of the season's four grades.

/** Levels of the season in one grade, the same 25 as one skin of the badge. */
const GRADE_LEVELS = 25;
const SEASON_TOP_LEVEL = 100;
const SEASON_BADGE_GRADES = [
	"Civilian Grade",
	"Freelance Grade",
	"Mercenary Grade",
	"Commando Grade",
] as const;

export interface SeasonLevelBadge {
	grade: string;
	level: number;
}

/** The grade a season level is in, and the level held to 1 to 100. */
export function getSeasonLevelBadge(level: number): SeasonLevelBadge {
	const safeLevel = Math.min(SEASON_TOP_LEVEL, Math.max(1, Math.floor(level)));
	return {
		grade:
			SEASON_BADGE_GRADES[Math.floor((safeLevel - 1) / GRADE_LEVELS)] ??
			SEASON_BADGE_GRADES[0],
		level: safeLevel,
	};
}

// ---------- The badge of a level ----------

/** Levels a Casual tier has, and levels one skin of the badge lasts. */
const TIER_LEVELS = 150;
const SKIN_LEVELS = 25;
/** The badge has 48 skins: 6 ribbon colours in each of 8 tiers of metal. */
const BADGE_SKINS = 48;
/** The last level with a badge of its own; past it the last one stays. */
export const CASUAL_BADGE_LEVELS = BADGE_SKINS * SKIN_LEVELS;

/** The body groups of each run of 5 levels within a skin. */
const BADGE_STEPS = [
	{ banner: 0, bullets: 0, plates: 0 },
	{ banner: 0, bullets: 1, plates: 0 },
	{ banner: 0, bullets: 2, plates: 1 },
	{ banner: 1, bullets: 3, plates: 2 },
	{ banner: 1, bullets: 4, plates: 3 },
] as const;

export interface CasualBadge {
	/** 1 with the ribbon under the ring, from the 16th level of a skin. */
	banner: number;
	/** How many pairs of bullets stand out at the sides, 0 to 4. */
	bullets: number;
	/** The level whose badge this is, 1 to CASUAL_BADGE_LEVELS. */
	level: number;
	/** The plates behind the stars, 0 to 3. */
	plates: number;
	/** The model's skin, 0 to 47. */
	skin: number;
	/** 1 to 5, one more each level. */
	stars: number;
	/** The Casual tier of the level, 1 to 8. */
	tier: number;
}

/** The badge TF2 gives a level: rank 312 is level 12 of tier 3. */
export function casualBadge(level: number): CasualBadge {
	const safe = Number.isFinite(level) ? Math.floor(level) : 1;
	const at = Math.min(CASUAL_BADGE_LEVELS, Math.max(1, safe)) - 1;
	const step = BADGE_STEPS[Math.floor(at / 5) % 5] ?? BADGE_STEPS[0];
	return {
		...step,
		level: at + 1,
		skin: Math.floor(at / SKIN_LEVELS),
		stars: (at % 5) + 1,
		tier: Math.floor(at / TIER_LEVELS) + 1,
	};
}
