// The sums behind a merc's service record: how far into the season level
// they are, how much XP the next level still needs, and whether they have
// played or have any XP yet. The board's record (service-record.tsx) and the lobby's
// (lobby/lobby-record.tsx) both read them.

import {
	CASUAL_LEVEL_COUNT,
	casualXpRequiredForLevel,
	type ProgressionSnapshot,
} from "@renown/game-data";

/** Season XP a whole tier of levels takes; past it the levels start again. */
const XP_PER_TIER = casualXpRequiredForLevel(CASUAL_LEVEL_COUNT);

export interface SeasonXpLine {
	/** XP earned inside the current level. */
	into: number;
	/** True on the last level of the tier: no next level to count to. */
	maxed: boolean;
	nextLevel: number;
	/** XP the whole current level takes. */
	span: number;
	/** XP still needed for the next level. */
	toNext: number;
}

export type SeasonXpProgress = Pick<
	ProgressionSnapshot,
	| "seasonLevel"
	| "seasonTier"
	| "seasonXp"
	| "seasonXpForLevel"
	| "seasonXpToNext"
>;

/**
 * Where the merc stands in their season level. The API sends the season's
 * total XP with the thresholds of the current level inside its tier, so the
 * tiers before this one come off first.
 */
export function seasonXpLine(progress: SeasonXpProgress): SeasonXpLine {
	const tierBase = (Math.max(1, progress.seasonTier) - 1) * XP_PER_TIER;
	const tierXp = Math.max(0, progress.seasonXp - tierBase);
	const span = Math.max(0, progress.seasonXpToNext - progress.seasonXpForLevel);
	const into = Math.min(span, Math.max(0, tierXp - progress.seasonXpForLevel));
	const maxed = span === 0;
	return {
		into,
		maxed,
		nextLevel: progress.seasonLevel + 1,
		span,
		toNext: maxed ? 0 : span - into,
	};
}

/** The words a screen reader hears for the season XP bar. */
export function seasonXpText(
	line: SeasonXpLine,
	format: (n: number) => string
) {
	return line.maxed
		? "Top season level reached"
		: `${format(line.into)} of ${format(line.span)} XP, ${format(line.toNext)} XP to level ${line.nextLevel}`;
}

/**
 * True once the merc has played: a mission cleared, a wave reached or time
 * in a run. Before that their tally would be a row of zeros.
 */
export function hasPlayed(
	progress: Pick<
		ProgressionSnapshot,
		"bestWave" | "missionsCompleted" | "timePlayedSeconds"
	>
): boolean {
	return (
		progress.missionsCompleted > 0 ||
		progress.bestWave > 0 ||
		progress.timePlayedSeconds > 0
	);
}

/** True once the merc has any XP, from a game or from the site: they have a
 * level and an XP bar to show. */
export function hasXp(
	progress: Pick<ProgressionSnapshot, "careerXp" | "seasonXp">
): boolean {
	return progress.careerXp > 0 || progress.seasonXp > 0;
}
