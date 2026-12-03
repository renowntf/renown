// Community goals: the fight's timeline. Every moment something happens
// (a tally, a deadline, midnight, a bulletin, the vote, Crit Hours and
// ÜberCharges starting or ending), in order, and what each moment that is
// not a tally does. Not re-exported.

import { COMMUNITY_DAY_MS } from "./community-goals-counters";
import { phaseOf } from "./community-goals-damage";
import {
	type Fight,
	flushRepair,
	heal,
	note,
	voteCloses,
} from "./community-goals-fight-state";
import { type CommunityTally, iso } from "./community-goals-plan";
import type { Moment } from "./community-goals-state";

/** Every moment from the start to `stop`, in order of play. */
export function fightMoments(
	f: Fight,
	tallies: readonly CommunityTally[],
	stop: number
): Moment[] {
	const { start } = f;
	const moments: Moment[] = [];
	for (const tally of tallies) {
		const t = Date.parse(tally.at);
		if (t > start && t <= stop) {
			moments.push({ kind: 0, t, tally });
		}
	}
	for (const objective of f.plan.objectives) {
		const due = Date.parse(objective.dueAt);
		if (due > start && due <= stop) {
			moments.push({ kind: 1, objective, t: due });
		}
		const opens = Date.parse(objective.opensAt);
		if (objective.kind === "sabotage" && opens >= start && opens <= stop) {
			moments.push({ kind: 3, objective, t: opens });
		}
	}
	for (
		let t =
			Math.floor(start / COMMUNITY_DAY_MS) * COMMUNITY_DAY_MS +
			COMMUNITY_DAY_MS;
		t < stop;
		t += COMMUNITY_DAY_MS
	) {
		moments.push({ kind: 2, t });
	}
	if (f.goal.vote) {
		for (let w = 0; w < f.plan.weeks; w++) {
			const t = voteCloses(f, w);
			if (f.winners[w] && t > start && t <= stop) {
				moments.push({ kind: 4, t, week: w });
			}
		}
	}
	f.critSpans.forEach((window, index) => {
		if (window.start >= start && window.start <= stop) {
			moments.push({ index, kind: 5, t: window.start });
		}
	});
	f.ubers.forEach((window, index) => {
		if (window.start >= start && window.start <= stop) {
			moments.push({ index, kind: 6, t: window.start });
		}
		if (window.end > start && window.end <= stop) {
			moments.push({ index, kind: 7, t: window.end });
		}
	});
	moments.sort((a, b) => a.t - b.t || a.kind - b.kind);
	return moments;
}

/** Midnight: the day's repairs go in the log, and a quiet day brings the
 * counterattack. */
function midnight(f: Fight, t: number): void {
	flushRepair(f, t);
	const rule = f.goal.counterattack;
	if (!rule) {
		return;
	}
	// A day the fight covers only in part needs only its part.
	const from = Math.max(f.start, t - COMMUNITY_DAY_MS);
	const need = (Math.max(0, rule.minDamage) * (t - from)) / COMMUNITY_DAY_MS;
	if (f.counter.day < need) {
		const add = heal(f, rule.heal);
		f.counter.healed += add;
		f.counter.count += 1;
		f.events.push({
			amount: Math.round(add),
			at: iso(t),
			dayDamage: Math.round(f.counter.day),
			hp: Math.round(f.hp),
			kind: "counterattack",
		});
	}
	f.counter.day = 0;
}

/** A moment that is not a tally. */
export function playMoment(
	f: Fight,
	moment: Exclude<Moment, { kind: 0 }>
): void {
	switch (moment.kind) {
		case 1: {
			const { objective } = moment;
			if (f.settled.has(objective.key)) {
				return;
			}
			f.settled.set(objective.key, { at: moment.t, status: "missed" });
			const add = heal(
				f,
				objective.healOnMiss * (phaseOf(f.goal, f.phase).penaltyMultiplier ?? 1)
			);
			f.penalties += add;
			f.events.push({
				amount: Math.round(add),
				at: iso(moment.t),
				hp: Math.round(f.hp),
				kind: "objective-missed",
				objectiveKey: objective.key,
			});
			return;
		}
		case 2:
			midnight(f, moment.t);
			return;
		case 3:
			f.opened.add(moment.objective.key);
			note(f, moment.t, {
				kind: "sabotage",
				objectiveKey: moment.objective.key,
			});
			return;
		case 4: {
			const winner = f.winners[moment.week];
			if (winner) {
				note(f, moment.t, { kind: "vote", optionId: winner });
			}
			return;
		}
		case 5: {
			const window = f.critSpans[moment.index];
			note(f, moment.t, {
				kind: "crit-hours",
				...(window ? { until: iso(window.end) } : {}),
			});
			return;
		}
		default: {
			const window = f.ubers[moment.index];
			if (!window) {
				return;
			}
			if (moment.kind === 6) {
				window.started = true;
				note(f, moment.t, { kind: "uber", until: iso(window.end) });
			} else if (window.started && window.popped === null) {
				note(f, moment.t, { kind: "uber-faded" });
			}
		}
	}
}
