// Previews of a boss fight for Admin: the fight at a few paces of its
// planned clears, run with the same code the API settles it with, and the
// fight Admin's layer runs at a given time.

import {
	COMMUNITY_HOUR_MS,
	type CommunityGoalCadence,
	type CommunityGoalDefinition,
	type CommunityGoalStatus,
	type CommunityTally,
	computeCommunityGoal,
} from "./community-goals";
import type { CommunityRotationOptions } from "./community-goals-rotation-config";
import { communityGoalsFor } from "./community-goals-rotation-schedule";
import { communitySeasonWindowAt } from "./community-goals-rotation-windows";
import { DEFAULT_COMMUNITY_GOALS } from "./community-goals-smissmas";
import {
	bossRotationHooks,
	findRosterBoss,
	forcedBossGoal,
	fullRoster,
	withBossOverrides,
} from "./tunables-bosses-roster";
import type { BossOverrides } from "./tunables-bosses-types";
import type { TunableValues } from "./tunables-fields";
import { DEFAULT_TUNABLES } from "./tunables-sections";

/** About what one merc's mission clear brings, as the balance tests count
 * it (community-goals-rotation.test.ts). */
const PER_CLEAR_COUNTS: Readonly<Record<string, number>> = {
	bombResets: 3,
	creditsCollected: 3000,
	giantsKilled: 6,
	missionsCompleted: 1,
	revives: 2,
	robotsKilled: 80,
	sentryBustersDestroyed: 1,
	tanksDestroyed: 1,
	wavesCleared: 7,
};

/** `clears` mission clears spread evenly over the fight, ending 8 hours
 * before it does, as the balance tests play it. */
export function bossPaceTallies(
	goal: CommunityGoalDefinition,
	clears: number
): CommunityTally[] {
	const start = Date.parse(goal.startsAt);
	const hours = Math.max(
		1,
		(Date.parse(goal.endsAt) - start) / COMMUNITY_HOUR_MS - 8
	);
	const count = Math.max(0, Math.round(clears));
	return Array.from({ length: count }, (_, index) => ({
		at: new Date(
			start + Math.ceil(((index + 1) * hours) / count) * COMMUNITY_HOUR_MS
		).toISOString(),
		counts: PER_CLEAR_COUNTS,
	}));
}

export interface BossPreviewCurve {
	clears: number;
	defeatedAt: string | null;
	/** Health over the fight, evenly sampled, the last at its end. */
	hp: readonly { at: string; hp: number }[];
	/** Share of the planned clears. */
	pace: number;
	status: CommunityGoalStatus;
}

export interface BossPreview {
	bossName: string;
	cadence: CommunityGoalCadence;
	endsAt: string;
	goalId: string;
	maxHp: number;
	/** Mission clears the fight is sized for: health over the damage of one. */
	plannedClears: number;
	curves: readonly BossPreviewCurve[];
	startsAt: string;
}

/**
 * The fight at a few paces of its planned clears (70%, 100% and 125% by
 * default): its health over time and whether it goes down or gets away.
 */
export function previewBossFight(
	goal: CommunityGoalDefinition,
	options: {
		damagePerClear?: number;
		paces?: readonly number[];
		samples?: number;
	} = {}
): BossPreview {
	const perClear =
		options.damagePerClear ?? DEFAULT_TUNABLES.communityGoals.damagePerClear;
	const planned = Math.max(1, Math.round(goal.maxHp / perClear));
	const paces = (options.paces ?? [0.7, 1, 1.25]).slice(0, 6);
	const samples = Math.max(2, Math.min(48, Math.floor(options.samples ?? 15)));
	const start = Date.parse(goal.startsAt);
	const end = Date.parse(goal.endsAt);
	const curves = paces.map((pace) => {
		const clears = Math.round(planned * pace);
		const tallies = bossPaceTallies(goal, clears);
		const hp: { at: string; hp: number }[] = [];
		for (let step = 0; step <= samples; step++) {
			const at = start + Math.round(((end - start) * step) / samples);
			const state = computeCommunityGoal(
				goal,
				tallies.filter((tally) => Date.parse(tally.at) <= at),
				at,
				{ eventLimit: 0 }
			);
			hp.push({ at: new Date(at).toISOString(), hp: state.hp });
		}
		const final = computeCommunityGoal(goal, tallies, end, { eventLimit: 0 });
		return {
			clears,
			defeatedAt: final.defeatedAt,
			hp,
			pace,
			status: final.status,
		};
	});
	return {
		bossName: goal.boss.name,
		cadence: goal.cadence,
		curves,
		endsAt: goal.endsAt,
		goalId: goal.id,
		maxHp: goal.maxHp,
		plannedClears: planned,
		startsAt: goal.startsAt,
	};
}

/**
 * The fight Admin's layer runs at `at`, for one cadence: the listed goal or
 * rotation boss in force then, or `bossId` forced into that week or season.
 */
export function bossFightAt(
	cadence: CommunityGoalCadence,
	at: Date | number | string,
	setup: {
		bossId?: string;
		goals?: readonly CommunityGoalDefinition[];
		options?: CommunityRotationOptions;
		overrides?: BossOverrides | null;
		values?: TunableValues;
	} = {}
): CommunityGoalDefinition | null {
	const values = setup.values ?? DEFAULT_TUNABLES;
	const overrides = setup.overrides ?? null;
	const base = withBossOverrides(
		setup.goals ?? DEFAULT_COMMUNITY_GOALS,
		setup.options ?? {},
		overrides,
		values
	);
	if (setup.bossId) {
		const listed = base.goals.find((goal) => goal.id === setup.bossId);
		if (listed) {
			return listed;
		}
		const boss = findRosterBoss(fullRoster(cadence, overrides), setup.bossId);
		if (!boss) {
			return null;
		}
		return forcedBossGoal(
			boss,
			cadence,
			bossRotationHooks(overrides, values),
			base.options,
			at,
			() =>
				base.options.season?.(new Date(at).getTime()) ??
				communitySeasonWindowAt(at)
		);
	}
	return communityGoalsFor(base.goals, at, base.options)[cadence];
}
