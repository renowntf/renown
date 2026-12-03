// The Smissmas 2026 weekly bosses: the goal every one of them is built on,
// Tuesday to Tuesday from the start of the season. Not re-exported.

import { type VoiceLines, weeklyRewards } from "./community-goals-authoring";
import {
	COMMUNITY_CLASSES,
	COMMUNITY_WEEK_MS,
} from "./community-goals-counters";
import type {
	CommunityBoss,
	CommunityGoalDefinition,
	CommunityPhase,
} from "./community-goals-definition";
import {
	smissmasOrders,
	smissmasSabotage,
} from "./community-goals-smissmas-orders";
import {
	SMISSMAS_VOTE,
	SMISSMAS_WEEKLY_HP,
	SMISSMAS_WEEKLY_REGEN,
	smissmasSources,
	smissmasTiers,
	smissmasVoice,
} from "./community-goals-smissmas-parts";
import { SMISSMAS_SEASON_GOAL } from "./community-goals-smissmas-season";

const SEASON_START = Date.parse(SMISSMAS_SEASON_GOAL.startsAt);

/** The weekly boss of week `week` (0 is the first). */
export function smissmasWeek(
	week: number,
	boss: CommunityBoss,
	phases: readonly CommunityPhase[],
	regenName: string,
	title: string,
	trophy: string,
	lines: VoiceLines,
	/** Its wild mechanics (an escort goes on its phase instead). */
	wild: Partial<CommunityGoalDefinition> = {}
): CommunityGoalDefinition {
	const start = SEASON_START + week * COMMUNITY_WEEK_MS;
	const id = `smissmas-2026-week-${week + 1}`;
	return {
		...wild,
		boss,
		cadence: "weekly",
		classWeakPoint: { classes: COMMUNITY_CLASSES, multiplier: 1.5 },
		contributorTiers: smissmasTiers(0.25, 0.25),
		enabled: true,
		endsAt: new Date(start + COMMUNITY_WEEK_MS).toISOString(),
		id,
		maxHp: SMISSMAS_WEEKLY_HP,
		name: `Smissmas 2026, week ${week + 1}`,
		objectives: { perWeek: 2, pinned: [], pool: smissmasOrders(0.4, 0.3) },
		penaltyName: "Coal in every stocking",
		phases,
		regenName,
		regenPerHour: SMISSMAS_WEEKLY_REGEN,
		rewards: weeklyRewards({
			early: {
				description: "Down in three days or less: +1,500 XP more.",
				hours: 96,
				name: "Express Delivery: +1,500 XP",
				xp: 1500,
			},
			id,
			// The title's Locker item: "Sleigh Breaker" is title-sleigh-breaker.
			title: {
				itemId: `title-${title.toLowerCase().replaceAll(" ", "-")}`,
				minDamage: 1500,
				name: title,
			},
			topXp: 2000,
			trophy,
			winName: "Boxing Day bonus: +1,500 XP",
			xpName: "Smissmas tip: +500 XP",
		}),
		sabotage: { chance: 0.5, pool: smissmasSabotage(0.5) },
		seed: id,
		sources: smissmasSources(0.8, 1),
		startsAt: new Date(start).toISOString(),
		theme: "winter",
		voice: smissmasVoice(boss.name, lines),
		vote: { hours: 24, pool: SMISSMAS_VOTE },
	};
}
