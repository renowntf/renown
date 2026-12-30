// Achievements: lasting feats, each one a coin that is struck again in a
// better metal as you go further. The four metals are the grades of TF2's
// own campaign coins: Gravel, Bronze, Silver and Australium.
//
// Every achievement reads a number Renown already keeps: a career stat, a
// count from the Collector's Book, or a level (levels.ts). Nothing here needs
// new game events.
//
// This is the index. The shape and the metals are in achievements/types.ts,
// the stat goals in achievements/goals.ts, and the coins in one file per
// category. Keep the folder the same in both worktrees.

import { CLASS_ACHIEVEMENTS } from "./achievements/classes";
import { COLLECTING_ACHIEVEMENTS } from "./achievements/collecting";
import {
	ECONOMY_ACHIEVEMENTS,
	OBJECTIVE_ACHIEVEMENTS,
	RUN_ACHIEVEMENTS,
	SURVIVAL_ACHIEVEMENTS,
} from "./achievements/runs";
import { SUPPORT_ACHIEVEMENTS } from "./achievements/support";
import {
	ACHIEVEMENT_TIERS,
	type AchievementDefinition,
} from "./achievements/types";
import { WRECKING_ACHIEVEMENTS } from "./achievements/wrecking";

export {
	type LevelCoinNumbers,
	levelCoinNumbers,
} from "./achievements/classes";
export { STAT_GOALS, STATS_WITHOUT_COINS } from "./achievements/goals";
export * from "./achievements/types";

/** Every coin, in the order coins are told in and shown. */
export const ACHIEVEMENTS: readonly AchievementDefinition[] = [
	...WRECKING_ACHIEVEMENTS,
	...SUPPORT_ACHIEVEMENTS,
	...OBJECTIVE_ACHIEVEMENTS,
	...RUN_ACHIEVEMENTS,
	...ECONOMY_ACHIEVEMENTS,
	...SURVIVAL_ACHIEVEMENTS,
	...CLASS_ACHIEVEMENTS,
	...COLLECTING_ACHIEVEMENTS,
];

/** Where one achievement stands for one player. */
export interface AchievementState {
	definition: AchievementDefinition;
	/** The next goal, or null once the Australium coin is struck. */
	next: number | null;
	/** -1 before Gravel, then 0 to 3 for the metal reached. */
	tier: number;
	value: number;
}

export function achievementState(
	definition: AchievementDefinition,
	value: number
): AchievementState {
	const clean = Math.max(0, Math.floor(value));
	let tier = -1;
	for (const [index, goal] of definition.goals.entries()) {
		if (clean >= goal) {
			tier = index;
		}
	}
	return {
		definition,
		next:
			tier >= definition.goals.length - 1
				? null
				: (definition.goals[tier + 1] ?? null),
		tier,
		value: clean,
	};
}

/** The task with its goal filled in: "Destroy 1,000 robots". */
export function achievementTask(
	definition: AchievementDefinition,
	goal: number
): string {
	if (goal === 1 && definition.once) {
		return definition.once;
	}
	return definition.task.replace("{n}", goal.toLocaleString("en-US"));
}

/** The unit beside a goal: "0 / 1 boss", "3 / 10 bosses". */
export function achievementUnit(
	definition: AchievementDefinition,
	goal: number
): string {
	return goal === 1 ? (definition.unitOne ?? definition.unit) : definition.unit;
}

/**
 * How near the next metal is, 0 to 1: the share of the way from the metal
 * reached to the next goal. 1 once the Australium coin is struck. Used to
 * sort by "closest to next tier".
 */
export function achievementNearness(state: AchievementState): number {
	if (state.next === null) {
		return 1;
	}
	const from = state.tier >= 0 ? (state.definition.goals[state.tier] ?? 0) : 0;
	const span = state.next - from;
	return span > 0 ? Math.min(1, Math.max(0, (state.value - from) / span)) : 0;
}

/** Coins there are to strike in total: four per achievement. */
export const ACHIEVEMENT_COIN_COUNT =
	ACHIEVEMENTS.length * ACHIEVEMENT_TIERS.length;
