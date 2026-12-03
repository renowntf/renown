// Community goals: the fight's answer at the moment it is asked for. Health,
// orders, the ballot and the optional parts as the page shows them. Not
// re-exported.

import {
	COMMUNITY_DAY_MS,
	COMMUNITY_WEEK_MS,
} from "./community-goals-counters";
import { phaseOf } from "./community-goals-damage";
import {
	type Fight,
	modifierAt,
	rateAt,
	voteCloses,
} from "./community-goals-fight-state";
import { communityDayAt, iso } from "./community-goals-plan";
import {
	COUNTERATTACK_NAME,
	type CommunityBallot,
	type CommunityGoalState,
	type CommunityGoalStatus,
	type CommunityObjectiveState,
	type CommunityObjectiveStatus,
	CRIT_NAME,
	communityStreakBonus,
	inWindow,
	KILLSTREAK_NAME,
	SECOND_WIND_NAME,
	UBER_NAME,
} from "./community-goals-state";

/** The day's exposed component, the counterattack and the class rules. */
function dailyParts(f: Fight, status: CommunityGoalStatus) {
	const { at, goal } = f;
	const showing = status === "active" || status === "upcoming";
	const day = communityDayAt(goal, at);
	const part = f.parts.get(f.plan.components[day] ?? "");
	const broke = f.partBroken.get(day);
	return {
		component:
			part && showing
				? {
						bonus: part.bonus,
						brokenAt: broke === undefined ? null : iso(broke),
						endsAt: iso(
							Math.min(f.start + (day + 1) * COMMUNITY_DAY_MS, f.end)
						),
						goal: part.goal,
						id: part.id,
						name: part.name,
						progress: f.partProgress.get(day) ?? 0,
						stat: part.stat,
					}
				: null,
		counterattack: goal.counterattack
			? {
					count: f.counter.count,
					heal: goal.counterattack.heal,
					healed: Math.round(f.counter.healed),
					minDamage: goal.counterattack.minDamage,
					name: goal.counterattack.name ?? COUNTERATTACK_NAME,
					today: Math.round(f.counter.day),
				}
			: null,
	};
}

/** Crit Hours and the ÜberCharge, the windows of the fight's clock. */
function windowParts(f: Fight, running: boolean) {
	const { at, goal } = f;
	const crit = goal.critHours;
	const critNow = running ? inWindow(f.critSpans, at) : null;
	const uber = goal.uber;
	const uberNow = running
		? f.ubers.find(
				(window) =>
					window.started &&
					window.popped === null &&
					window.start <= at &&
					at < window.end
			)
		: undefined;
	return {
		critHours: crit
			? {
					active: critNow
						? { endsAt: iso(critNow.end), startsAt: iso(critNow.start) }
						: null,
					multiplier: crit.multiplier,
					name: crit.name ?? CRIT_NAME,
					windows: f.plan.critWindows
						.filter(
							(window) =>
								window.week === f.week &&
								(crit.announced === true || Date.parse(window.startsAt) <= at)
						)
						.map(({ endsAt, startsAt }) => ({ endsAt, startsAt })),
				}
			: null,
		uber: uber
			? {
					active: uberNow
						? {
								endsAt: iso(uberNow.end),
								goal: uber.goal,
								progress: uberNow.progress,
								startsAt: iso(uberNow.start),
							}
						: null,
					label: uber.label,
					name: uber.name ?? UBER_NAME,
					windows: f.ubers
						.filter((window) => window.started)
						.map((window) => ({
							endsAt: iso(window.end),
							goal: uber.goal,
							poppedAt: window.popped === null ? null : iso(window.popped),
							progress: window.progress,
							startsAt: iso(window.start),
						})),
				}
			: null,
	};
}

/** The optional parts as the page shows them, at `at`. */
function extras(f: Fight, status: CommunityGoalStatus) {
	const { at, escort, goal, streak, wind } = f;
	const running = status === "active";
	const showing = running || status === "upcoming";
	const streakRule = f.streakRule;
	const rule = goal.secondWind;
	const daily = dailyParts(f, status);
	const windows = windowParts(f, running);
	return {
		component: daily.component,
		counterattack: daily.counterattack,
		critHours: windows.critHours,
		escort:
			running && escort.now
				? {
						healPerHour: escort.now.healPerHour,
						hp: Math.round(escort.hp),
						maxHp: escort.now.hp,
						name: escort.now.name,
						phase: escort.phase,
					}
				: null,
		escortsDown: f.escortsDown,
		killstreak: streakRule
			? {
					best: streak.best,
					current: streak.current,
					history: f.streakHistory,
					hourGoal: streakRule.min,
					hourProgress: streak.hour >= 0 ? Math.round(streak.hourCount) : 0,
					multiplier: 1 + communityStreakBonus(goal, streak.current),
					name: streakRule.name ?? KILLSTREAK_NAME,
					stat: streakRule.stat,
				}
			: null,
		resistClass: showing
			? f.plan.resistClasses[communityDayAt(goal, at)] || null
			: null,
		secondWind: rule
			? {
					at: wind.at === null ? null : iso(wind.at),
					below: rule.below,
					healTo: rule.healTo,
					healed: Math.round(wind.healed),
					name: rule.name ?? SECOND_WIND_NAME,
					orderId: rule.orderId ?? null,
					status: wind.status,
				}
			: null,
		uber: windows.uber,
	};
}

/** The orders of the weeks so far, as they stand at `at`. */
function objectiveStates(f: Fight): CommunityObjectiveState[] {
	const { at } = f;
	return f.plan.objectives
		.filter(
			(objective) =>
				objective.week <= f.week &&
				(objective.kind === "order" || Date.parse(objective.opensAt) <= at)
		)
		.map((objective): CommunityObjectiveState => {
			const done = f.settled.get(objective.key);
			let standing: CommunityObjectiveStatus = "open";
			if (done) {
				standing = done.status;
			} else if (Date.parse(objective.opensAt) > at || at < f.start) {
				standing = "upcoming";
			} else if (f.defeatedAt !== null || Date.parse(objective.dueAt) <= at) {
				standing = "void";
			}
			return {
				...objective,
				progress: f.progress.get(objective.key) ?? 0,
				settledAt: done ? iso(done.at) : null,
				status: standing,
			};
		});
}

/** This week's ballot, while the goal has a vote. */
function ballotOf(
	f: Fight,
	status: CommunityGoalStatus
): CommunityBallot | null {
	const { at, week } = f;
	const ballotIds = f.plan.ballots[week];
	if (!(f.goal.vote && ballotIds) || ballotIds.length === 0) {
		return null;
	}
	return {
		closesAt: iso(voteCloses(f, week)),
		counts: f.votes?.[String(week)] ?? {},
		open:
			status === "active" &&
			at >= f.start + week * COMMUNITY_WEEK_MS &&
			at < voteCloses(f, week),
		options: ballotIds.flatMap((id) => {
			const option = f.voteOptions.get(id);
			return option ? [option] : [];
		}),
		week,
		winner: at >= voteCloses(f, week) ? (f.winners[week] ?? null) : null,
	};
}

/** The fight's answer with `status`. */
export function fightAnswer(
	f: Fight,
	status: CommunityGoalStatus
): CommunityGoalState {
	const { at, goal } = f;
	const platesNow = phaseOf(goal, f.phase).plates;
	return {
		asOf: iso(at),
		ballot: ballotOf(f, status),
		bySource: f.bySource,
		damageDealt: Math.round(f.dealt),
		defeatedAt: f.defeatedAt === null ? null : iso(f.defeatedAt),
		events: f.events.slice(-Math.max(0, f.limit)).reverse(),
		featured: f.featured,
		goalId: goal.id,
		hp: Math.round(f.hp),
		maxHp: f.max,
		modifier: status === "active" ? modifierAt(f, at) : null,
		objectives: objectiveStates(f),
		overkill: Math.round(f.overkill),
		penalties: Math.round(f.penalties),
		phase: f.phase,
		phaseHistory: f.phaseHistory,
		plates:
			status === "active" && platesNow && f.plateHp > 0
				? { hp: Math.round(f.plateHp), max: platesNow.hp, name: platesNow.name }
				: null,
		platesBroken: f.platesBroken,
		regenPerHour: status === "active" ? rateAt(f, at) : 0,
		repaired: Math.round(f.repaired),
		status,
		weakClass:
			status === "active" || status === "upcoming"
				? (f.plan.weakClasses[communityDayAt(goal, at)] ?? null)
				: null,
		week: f.week,
		weeks: f.plan.weeks,
		...extras(f, status),
	};
}
