// Community goals for every season and every week. Admin goals and the
// Smissmas defaults come first; any stretch of time none of them covers gets
// a boss built here, so a season boss and a weekly boss are always running
// (community-goals-rotation-schedule.ts picks which).
//
// - Seasons follow the season schedule: the API passes the season in force
//   (community-goals-rotation-windows.ts has the default calendar).
// - Everything is drawn from the season number or the week's Tuesday, so the
//   API and the site build the same boss for the same week.
// - The weekly boss is sized for about ROTATION_WEEKLY_CLEARS mission clears,
//   the season boss for about ROTATION_SEASON_CLEARS a month. Each week three
//   stock missions are featured, never the same as the week before.
// - Every boss has a kit of its own (see RotationKit): one or two wild
//   mechanics for a weekly boss, five for a season boss. Every number in a
//   kit is a share of the boss's health or of the pace it is sized for, so a
//   community at that pace still wins.
//
// The tuning and shapes are in community-goals-rotation-config.ts, the
// roster in community-goals-rotation-*-bosses.ts, the shared orders, kits,
// rewards and phases in the other community-goals-rotation-*.ts files.
//
// Time never comes from the clock here: every function takes `now`.

import { contributorTiers } from "./community-goals-authoring";
import {
	COMMUNITY_CLASSES,
	COMMUNITY_DAY_MS,
	COMMUNITY_HOUR_MS,
	COMMUNITY_WEEK_MS,
} from "./community-goals-counters";
import type {
	CommunityBoss,
	CommunityGoalDefinition,
	CommunityObjectiveTemplate,
} from "./community-goals-definition";
import { communityRotation } from "./community-goals-plan";
import {
	type CommunityRotationOptions,
	type CommunitySeasonWindow,
	ROTATION_DAMAGE_PER_CLEAR,
	ROTATION_REPAIR_SHARE,
	ROTATION_SEASON_CLEARS,
	ROTATION_SEASON_FEATURED,
	ROTATION_WEEKLY_CLEARS,
	ROTATION_WEEKLY_FEATURED,
	type RotationBoss,
	type RotationSizing,
} from "./community-goals-rotation-config";
import {
	kitParts,
	rotationVoice,
	seasonKit,
	withEscort,
} from "./community-goals-rotation-kit";
import {
	ROTATION_VOTE,
	rotationFeaturedOrder,
	rotationOrders,
	rotationSabotage,
	rotationSources,
} from "./community-goals-rotation-orders";
import {
	rotationSeasonPhases,
	rotationSeasonRewards,
	rotationWeeklyPhases,
	rotationWeeklyRewards,
} from "./community-goals-rotation-rewards";
import { ROTATION_SEASON_BOSSES } from "./community-goals-rotation-season-bosses";
import { ROTATION_WEEKLY_BOSSES } from "./community-goals-rotation-weekly-bosses";
import { communityWeekWindowAt } from "./community-goals-rotation-windows";
import { MONTH_NAMES, toIso } from "./lib/calendar";
import { MVM_MISSIONS } from "./mvm-missions";

/** Every robot a rotation boss can be, for the tests. */
export const ROTATION_BOSS_ROBOT_IDS: readonly string[] = [
	...ROTATION_SEASON_BOSSES.map((boss) => boss.robotId),
	...ROTATION_WEEKLY_BOSSES.map((boss) => boss.robotId),
];

/** The difficulties a featured mission is drawn from. */
const FEATURED_DIFFICULTIES: readonly string[] = [
	"intermediate",
	"advanced",
	"expert",
];

// ---------- Missions ----------

/** The stock missions a featured mission can be, in catalog order. */
export function rotationFeaturedPool(missionIds?: Iterable<string>): string[] {
	const all = MVM_MISSIONS.filter((mission) =>
		FEATURED_DIFFICULTIES.includes(mission.difficulty)
	).map((mission) => mission.id);
	if (!missionIds) {
		return all;
	}
	const enabled = new Set(missionIds);
	const kept = all.filter((id) => enabled.has(id));
	// Too few left to rotate: feature from the whole list.
	return kept.length >= ROTATION_WEEKLY_FEATURED * 2 ? kept : all;
}

/** A week's featured missions. Never one of the week before's while the
 * pool holds enough. */
export function rotationWeeklyFeatured(
	weekIndex: number,
	missionIds?: Iterable<string>
): string[] {
	const at = Math.max(0, Math.floor(weekIndex));
	return (
		communityRotation(
			rotationFeaturedPool(missionIds),
			ROTATION_WEEKLY_FEATURED,
			"renown-rotation:featured",
			at + 1
		)[at] ?? []
	);
}

// ---------- The bosses ----------

function sizingOf(options: CommunityRotationOptions): RotationSizing {
	return {
		damagePerClear: ROTATION_DAMAGE_PER_CLEAR,
		repairShare: ROTATION_REPAIR_SHARE,
		seasonClears: ROTATION_SEASON_CLEARS,
		weeklyClears: ROTATION_WEEKLY_CLEARS,
		...options.bosses?.sizing,
	};
}

/** What the page shows of a boss. */
function bossCard(boss: RotationBoss): CommunityBoss {
	return {
		epithet: boss.epithet,
		flavour: boss.flavour,
		name: boss.name,
		robotId: boss.robotId,
		title: boss.title,
	};
}

/** The `round`th pick of a rotation that never picks the same twice in a
 * row. Rounds before 0 count as 0. */
function pickAt<T extends { robotId: string }>(
	list: readonly T[],
	seed: string,
	round: number
): T {
	const at = Math.max(0, Math.floor(round));
	const ids = list.map((entry) => entry.robotId);
	const id = communityRotation(ids, 1, seed, at + 1)[at]?.[0];
	return list.find((entry) => entry.robotId === id) ?? (list[0] as T);
}

function roundHp(value: number): number {
	return Math.max(10_000, Math.round(value / 1000) * 1000);
}

function dayLabel(at: number): string {
	const date = new Date(at);
	return `${date.getUTCDate()} ${MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** Hours, as the id suffix of a goal that starts late: "2027-01-05T00". */
function hourKey(at: number): string {
	return toIso(at).slice(0, 13);
}

/** A goal's repairs an hour: its repair share of health over its span. */
function regenOf(hp: number, repairShare: number, span: number): number {
	return Math.round((hp * repairShare) / (span / COMMUNITY_HOUR_MS));
}

/**
 * The weekly boss for the week starting on `week` (a Tuesday, see
 * communityWeekWindowAt), running from `startsAt` to `endsAt` (the whole
 * week unless an Admin goal takes part of it).
 */
export function rotationWeeklyGoal(
	week: Date | number | string,
	options: CommunityRotationOptions & {
		endsAt?: number;
		startsAt?: number;
	} = {}
): CommunityGoalDefinition {
	const window = communityWeekWindowAt(week);
	const weekStart = Date.parse(window.startsAt);
	const start = options.startsAt ?? weekStart;
	const end = options.endsAt ?? Date.parse(window.endsAt);
	const key = window.startsAt.slice(0, 10);
	const seed = `rotation-week-${key}`;
	const boss =
		options.bosses?.pick?.("weekly", window.index, window.startsAt) ??
		pickAt(ROTATION_WEEKLY_BOSSES, "renown-rotation:weekly-boss", window.index);
	const featured = rotationWeeklyFeatured(window.index, options.missionIds);
	const span = Math.max(COMMUNITY_HOUR_MS, end - start);
	const sizing = sizingOf(options);
	const clears = sizing.weeklyClears * (span / COMMUNITY_WEEK_MS);
	const hp = roundHp(clears * sizing.damagePerClear);
	const regenPerHour = regenOf(hp, sizing.repairShare, span);
	// Filling the half-way order in time pulls the plug on a Second Wind.
	const kit = kitParts(boss.kit, {
		clears,
		damagePerClear: sizing.damagePerClear,
		hp,
		plugOrder: "half-way",
		regenPerHour,
		season: false,
		span,
	});
	const goal: CommunityGoalDefinition = {
		...kit.goal,
		boss: bossCard(boss),
		cadence: "weekly",
		classWeakPoint: { classes: COMMUNITY_CLASSES, multiplier: 1.5 },
		contributorTiers: contributorTiers(
			"Wrecker",
			[1000, 6000, 15_000, 40_000],
			[200, 500, 1000, 2000]
		),
		enabled: true,
		endsAt: toIso(end),
		id: start === weekStart ? seed : `${seed}-from-${hourKey(start)}`,
		maxHp: hp,
		name: `Week of ${dayLabel(weekStart)}`,
		objectives: {
			perWeek: 1,
			pinned: [
				{
					damageOnDone: Math.round(hp * 0.05),
					dueAfterHours: 96,
					goal: Math.max(1, Math.round(clears / 2)),
					healOnMiss: Math.round(hp * 0.08),
					id: "half-way",
					stat: "missionsCompleted",
					title: "Clear {goal} missions by Saturday",
				},
				rotationFeaturedOrder(clears, hp, featured),
			],
			pool: rotationOrders(clears, hp),
		},
		phases: withEscort(rotationWeeklyPhases(boss), kit.escort),
		regenName: "Gray Mann's repair crew",
		regenPerHour,
		rewards: rotationWeeklyRewards(boss),
		penaltyName: "Emergency repairs",
		sabotage: { chance: 0.3, pool: rotationSabotage(clears, hp) },
		seed,
		sources: rotationSources(ROTATION_WEEKLY_FEATURED, featured),
		startsAt: toIso(start),
		voice: rotationVoice(boss.name, boss.kit),
		vote: { hours: 24, pool: ROTATION_VOTE },
	};
	return options.bosses?.edit ? options.bosses.edit(goal, boss) : goal;
}

/**
 * The season boss for one season, running from `startsAt` to `endsAt` (the
 * whole season unless an Admin goal takes part of it).
 */
export function rotationSeasonGoal(
	season: CommunitySeasonWindow,
	options: CommunityRotationOptions & {
		endsAt?: number;
		startsAt?: number;
	} = {}
): CommunityGoalDefinition {
	const seasonStart = Date.parse(season.startsAt);
	const start = options.startsAt ?? seasonStart;
	const end = options.endsAt ?? Date.parse(season.endsAt);
	const seed = `rotation-season-${season.number}`;
	const boss =
		options.bosses?.pick?.("season", season.number, season.startsAt) ??
		pickAt(
			ROTATION_SEASON_BOSSES,
			"renown-rotation:season-boss",
			season.number
		);
	const pool = rotationFeaturedPool(options.missionIds);
	const span = Math.max(COMMUNITY_HOUR_MS, end - start);
	const sizing = sizingOf(options);
	const clears = sizing.seasonClears * (span / (30 * COMMUNITY_DAY_MS));
	const hp = roundHp(clears * sizing.damagePerClear);
	// Orders are drawn each week, so they are sized for a week of the season.
	const weekly = clears * Math.min(1, COMMUNITY_WEEK_MS / span);
	const regenPerHour = regenOf(hp, sizing.repairShare, span);
	const fullKit = seasonKit(boss);
	// A boss with a Second Wind has a weekly order that pulls its plug. It
	// never repairs the boss when missed: it only takes the Second Wind away.
	const plug: CommunityObjectiveTemplate[] = fullKit.secondWind
		? [
				{
					damageOnDone: Math.round((hp / 4) * 0.03),
					dueAfterHours: 168,
					goal: Math.max(1, Math.round((80 * weekly) / 100)),
					healOnMiss: 0,
					id: "pull-the-plug",
					stat: "sentryBustersDestroyed",
					title: `Pull the plug on its ${fullKit.secondWind}: stop {goal} Sentry Busters this week`,
				},
			]
		: [];
	const kit = kitParts(fullKit, {
		clears,
		damagePerClear: sizing.damagePerClear,
		hp,
		...(plug.length > 0 ? { plugOrder: "pull-the-plug" } : {}),
		regenPerHour,
		season: true,
		span,
	});
	const goal: CommunityGoalDefinition = {
		...kit.goal,
		boss: bossCard(boss),
		cadence: "season",
		classWeakPoint: { classes: COMMUNITY_CLASSES, multiplier: 1.5 },
		contributorTiers: contributorTiers(
			"Wrecker",
			[2000, 20_000, 60_000, 150_000],
			[500, 1500, 3000, 5000]
		),
		enabled: true,
		endsAt: toIso(end),
		id: start === seasonStart ? seed : `${seed}-from-${hourKey(start)}`,
		maxHp: hp,
		name: season.label ?? `Season ${season.number}`,
		objectives: {
			perWeek: 2,
			pinned: plug,
			pool: [
				rotationFeaturedOrder(weekly, hp / 4, pool),
				...rotationOrders(weekly, hp / 4),
			],
		},
		phases: withEscort(rotationSeasonPhases(boss, hp), kit.escort),
		regenName: "Gray Mann's repair crew",
		regenPerHour,
		rewards: rotationSeasonRewards(boss, hp),
		penaltyName: "Emergency repairs",
		sabotage: { chance: 0.4, pool: rotationSabotage(weekly, hp / 4) },
		seed,
		sources: rotationSources(ROTATION_SEASON_FEATURED, pool),
		startsAt: toIso(start),
		voice: rotationVoice(boss.name, fullKit),
		vote: { hours: 24, pool: ROTATION_VOTE },
	};
	return options.bosses?.edit ? options.bosses.edit(goal, boss) : goal;
}
