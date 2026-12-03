// Community goals rotation: which goals are on. An Admin (or default) goal
// while one runs, else the rotation's boss for the stretch none covers, so a
// season boss and a weekly boss are always running.
//
// Time never comes from the clock here: every function takes `now`.

import {
	COMMUNITY_WEEK_MS,
	type CommunityGoalCadence,
} from "./community-goals-counters";
import type { CommunityGoalDefinition } from "./community-goals-definition";
import { communityGoalsAt } from "./community-goals-feed";
import {
	rotationSeasonGoal,
	rotationWeeklyGoal,
} from "./community-goals-rotation";
import type {
	CommunityRotationOptions,
	CommunitySeasonWindow,
} from "./community-goals-rotation-config";
import {
	communitySeasonWindowAt,
	communityWeekWindowAt,
} from "./community-goals-rotation-windows";
import { rotationWeekStart } from "./contract-rotation";
import { toMs } from "./lib/calendar";

/** The season in force at `at`: the one passed, else the calendar month. */
function seasonAt(
	at: number,
	options: CommunityRotationOptions
): CommunitySeasonWindow {
	const given = options.season?.(at) ?? null;
	if (given) {
		const start = Date.parse(given.startsAt);
		const end = Date.parse(given.endsAt);
		if (
			Number.isFinite(start) &&
			Number.isFinite(end) &&
			start <= at &&
			at < end
		) {
			return given;
		}
	}
	return communitySeasonWindowAt(at);
}

function enabledOf(
	goals: readonly CommunityGoalDefinition[],
	cadence: CommunityGoalCadence
): CommunityGoalDefinition[] {
	return goals.filter((goal) => goal.enabled && goal.cadence === cadence);
}

/** The gap around `at` that no goal of the list covers, inside a window. */
function gapAt(
	goals: readonly CommunityGoalDefinition[],
	at: number,
	window: { end: number; start: number }
): { end: number; start: number } | null {
	let start = window.start;
	let end = window.end;
	for (const goal of goals) {
		const from = Date.parse(goal.startsAt);
		const to = Date.parse(goal.endsAt);
		if (from <= at && at < to) {
			return null;
		}
		if (to <= at && to > start) {
			start = to;
		}
		if (from > at && from < end) {
			end = from;
		}
	}
	return start < end ? { end, start } : null;
}

function generatedAt(
	goals: readonly CommunityGoalDefinition[],
	cadence: CommunityGoalCadence,
	at: number,
	options: CommunityRotationOptions
): CommunityGoalDefinition | null {
	const mine = enabledOf(goals, cadence);
	if (cadence === "weekly") {
		const week = communityWeekWindowAt(at);
		const gap = gapAt(mine, at, {
			end: Date.parse(week.endsAt),
			start: Date.parse(week.startsAt),
		});
		return gap
			? rotationWeeklyGoal(at, {
					...options,
					endsAt: gap.end,
					startsAt: gap.start,
				})
			: null;
	}
	const season = seasonAt(at, options);
	const gap = gapAt(mine, at, {
		end: Date.parse(season.endsAt),
		start: Date.parse(season.startsAt),
	});
	return gap
		? rotationSeasonGoal(season, {
				...options,
				endsAt: gap.end,
				startsAt: gap.start,
			})
		: null;
}

/**
 * The season and weekly goals at `now`: an Admin (or default) goal while
 * one runs, else the rotation's boss for the stretch none covers. Unlike
 * communityGoalsAt there is always one of each running.
 */
export function communityGoalsFor(
	goals: readonly CommunityGoalDefinition[],
	now: Date | number | string,
	options: CommunityRotationOptions = {}
): { season: CommunityGoalDefinition; weekly: CommunityGoalDefinition } {
	const at = toMs(now);
	const running = communityGoalsAt(goals, at);
	const pick = (cadence: CommunityGoalCadence): CommunityGoalDefinition => {
		const listed = running[cadence];
		if (
			listed &&
			Date.parse(listed.startsAt) <= at &&
			at < Date.parse(listed.endsAt)
		) {
			return listed;
		}
		return (
			generatedAt(goals, cadence, at, options) ??
			// Not reached: a moment no goal covers is always in a gap.
			(cadence === "weekly"
				? rotationWeeklyGoal(at, options)
				: rotationSeasonGoal(seasonAt(at, options), options))
		);
	};
	return { season: pick("season"), weekly: pick("weekly") };
}

/**
 * Every goal, listed or built, that ran at any time from `from` to `to`, in
 * order of start. For the API to settle fights that ended while nobody
 * looked.
 */
export function communityGoalsBetween(
	goals: readonly CommunityGoalDefinition[],
	from: Date | number | string,
	to: Date | number | string,
	options: CommunityRotationOptions = {}
): CommunityGoalDefinition[] {
	const start = toMs(from);
	const end = toMs(to);
	const found = new Map<string, CommunityGoalDefinition>();
	const keep = (goal: CommunityGoalDefinition | null) => {
		if (
			goal &&
			Date.parse(goal.startsAt) <= end &&
			Date.parse(goal.endsAt) > start
		) {
			found.set(goal.id, goal);
		}
	};
	for (const goal of goals) {
		if (goal.enabled) {
			keep(goal);
		}
	}
	// Every gap starts at a window's start or where a listed goal ends, so
	// building the goal at each of those moments finds them all.
	const moments = new Set<number>([start, end]);
	for (const goal of goals) {
		moments.add(Date.parse(goal.endsAt));
		moments.add(Date.parse(goal.startsAt) - 1);
	}
	for (
		let week = rotationWeekStart(end);
		week + COMMUNITY_WEEK_MS > start;
		week -= COMMUNITY_WEEK_MS
	) {
		moments.add(week);
	}
	let season = seasonAt(end, options);
	for (let step = 0; step < 120 && Date.parse(season.endsAt) > start; step++) {
		const opens = Date.parse(season.startsAt);
		moments.add(opens);
		season = seasonAt(opens - 1, options);
	}
	for (const moment of moments) {
		if (!Number.isFinite(moment) || moment > end) {
			continue;
		}
		// A window that opened before `from` is built at `from`.
		const at = Math.max(moment, start);
		keep(generatedAt(goals, "weekly", at, options));
		keep(generatedAt(goals, "season", at, options));
	}
	return [...found.values()].sort(
		(a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)
	);
}
