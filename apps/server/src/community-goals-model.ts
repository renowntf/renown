import {
	COMMUNITY_HOUR_MS,
	type CommunityGoalDefinition,
	type CommunityRotationOptions,
	type CommunitySeasonWindow,
	communityGoalsFor,
	DEFAULT_COMMUNITY_GOALS,
	effectiveTunables,
	type RenownAdminConfig,
	withBossOverrides,
} from "@renown/game-data";

import { seasonInForce } from "./tunables-store";

// Community goals: one giant robot the whole community fights on the
// website (rules in game-data community-goals.ts, the bosses of each season
// and week in community-goals-smissmas.ts and community-goals-rotation.ts).
//
// - `renown_community_tallies` keeps the community's counts per hour, keyed
//   by the hour's end ("2026-12-01T05:00:00.000Z"). Counts are new in that
//   hour, never running totals, by communityCounterKey: `stat`,
//   `stat@mission`, `stat@playlist`, and each again `~class`.
// - `renown_community_merc_tallies` keeps the same per merc and hour, keyed
//   steamId:hour, for each merc's own damage and the top mercs.
// - `renown_community_marks` keeps, per game server and merc, the stats the
//   last counted sync reported. A sync counts only what is new since then,
//   and only the request that moves the mark counts it, so a resent or
//   stale sync, or two at once, never count twice.
// - `renown_community_votes`: one vote per merc, goal and week, keyed
//   goalId:week:steamId. A merc may change it while voting is open.
// - `renown_community_rewards`: what each merc got from a goal, keyed
//   goalId:steamId, written once. The XP goes to `renown_xp_grants` (the next
//   game server sync pays it, as cake and daily duty) and Locker items to
//   `renown_reward_grants`, both keyed so each is given once.
// - `renown_community_settlements`: one per goal whose rewards are paid.
//
// Fights are settled lazily, on a read or a sync, a few minutes after they
// end. Every write is keyed, so two settlements at once pay once.
//
// This module holds the collections, their rows and the goals in force.
// Counting is in community-goals-tally.ts, reading a fight in
// community-goals-board.ts, paying it in community-goals-settle.ts, and
// community-goals-store.ts answers the routes.

export const COMMUNITY_TALLIES = "renown_community_tallies";
export const COMMUNITY_MERC_TALLIES = "renown_community_merc_tallies";
export const COMMUNITY_MARKS = "renown_community_marks";
export const COMMUNITY_VOTES = "renown_community_votes";
export const COMMUNITY_REWARDS = "renown_community_rewards";
export const COMMUNITY_SETTLEMENTS = "renown_community_settlements";

export interface StoredTally {
	_id: string;
	at: Date;
	counts?: Record<string, unknown>;
	steamId?: string;
}

export interface StoredMark {
	_id: string;
	at: Date;
	sequence: number;
	stats: Record<string, number>;
}

export interface StoredVote {
	_id: string;
	at: Date;
	goalId: string;
	optionId: string;
	steamId: string;
	week: number;
}

export interface StoredCommunityReward {
	_id: string;
	at: Date;
	damage: number;
	goalId: string;
	/** Locker items given. */
	items: string[];
	rank: number;
	/** Reward ids earned. */
	rewards: string[];
	steamId: string;
	tier: string | null;
	xp: number;
}

export interface StoredSettlement {
	_id: string;
	at: Date;
	defeatedAt: Date | null;
	mercs: number;
	status: string;
}

/** The end of the hour a moment falls in: its tally's `at`. */
export function communityHourOf(now: number): number {
	return (
		Math.floor(now / COMMUNITY_HOUR_MS) * COMMUNITY_HOUR_MS + COMMUNITY_HOUR_MS
	);
}

/** The key of a merc's vote for one week of a goal. */
export function communityVoteId(
	goalId: string,
	week: number,
	steamId: string
): string {
	return `${goalId}:${week}:${steamId}`;
}

// ---------- The goals in force ----------

/** One season's dates from the season schedule, when it has an end. */
function seasonWindowOf(
	config: RenownAdminConfig,
	at: number
): CommunitySeasonWindow | null {
	const season = seasonInForce(config, new Date(at));
	if (!season.endDate) {
		return null;
	}
	const start = Date.parse(`${season.startDate}T00:00:00.000Z`);
	// The end date is the season's last day.
	const end = Date.parse(`${season.endDate}T00:00:00.000Z`) + 86_400_000;
	if (!(Number.isFinite(start) && Number.isFinite(end) && start < end)) {
		return null;
	}
	return {
		endsAt: new Date(end).toISOString(),
		label: season.label,
		number: season.number,
		startsAt: new Date(start).toISOString(),
	};
}

/** The goal list (Admin's, or the defaults) and the rotation's settings,
 * before Admin's boss layer. */
export function communityGoalBase(config: RenownAdminConfig): {
	goals: readonly CommunityGoalDefinition[];
	options: CommunityRotationOptions;
} {
	return {
		goals: config.communityGoals ?? DEFAULT_COMMUNITY_GOALS,
		options: {
			missionIds: config.enabledMissionIds,
			season: (at) => seasonWindowOf(config, at),
		},
	};
}

/** The goal list and the rotation's settings, with Admin's boss layer
 * (tunables-bosses.ts: edits, disabled and custom bosses, order, pins) and
 * the rotation sizing tunables. */
export function communityGoalSetup(config: RenownAdminConfig): {
	goals: readonly CommunityGoalDefinition[];
	options: CommunityRotationOptions;
} {
	const base = communityGoalBase(config);
	return withBossOverrides(
		base.goals,
		base.options,
		config.bossOverrides,
		effectiveTunables(config)
	);
}

/** The season goal and the weekly goal running now. */
export function currentCommunityGoals(
	config: RenownAdminConfig,
	now: Date
): CommunityGoalDefinition[] {
	const { goals, options } = communityGoalSetup(config);
	const { season, weekly } = communityGoalsFor(goals, now, options);
	return [season, weekly];
}
