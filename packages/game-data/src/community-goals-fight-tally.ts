// Community goals: one tally as the fight plays it. An ÜberCharge up for it
// soaks all of it, unless the tally's own counts pop it; else the escort
// takes its share, the plates theirs, and the boss the rest. Then the day's
// component and the open orders count it. Not re-exported.

import {
	COMMUNITY_HOUR_MS,
	communityCounterKey,
} from "./community-goals-counters";
import { communityDamage, countOf, phaseOf } from "./community-goals-damage";
import {
	afterHit,
	bonusHit,
	type Fight,
	modifierAt,
	note,
	strike,
} from "./community-goals-fight-state";
import { countStreak } from "./community-goals-fight-streak";
import {
	type CommunityTally,
	communityDayAt,
	communityWeekAt,
	iso,
} from "./community-goals-plan";
import { communityStreakBonus, inWindow } from "./community-goals-state";

/** The ÜberCharge up for a tally at t; the tally's own counts may pop it. */
function shieldFor(f: Fight, t: number, tally: CommunityTally) {
	const rule = f.goal.uber;
	if (!rule) {
		return;
	}
	const shield = f.ubers.find(
		(window) =>
			window.popped === null && window.start <= t - 1 && t - 1 < window.end
	);
	if (shield) {
		shield.started = true;
		shield.progress += countOf(tally.counts, f.uberKey);
		if (shield.progress >= Math.max(Number.MIN_VALUE, rule.goal)) {
			shield.popped = t;
			note(f, t, { kind: "uber-popped" });
		}
	}
	return shield;
}

/** The tally's damage on the escort, the plates and the boss. */
function landDamage(
	f: Fight,
	t: number,
	result: ReturnType<typeof communityDamage>,
	platesUp: boolean,
	resisted: { resistClass?: string; resisted?: number }
): void {
	for (const hit of result.hits) {
		const entry = f.bySource[hit.sourceId] ?? { count: 0, damage: 0 };
		entry.count += hit.count;
		entry.damage += hit.damage;
		f.bySource[hit.sourceId] = entry;
	}
	f.counter.day += result.total;
	let toBoss = result.total;
	let onEscort = 0;
	const guard = f.escort.now;
	if (guard && result.escortDamage > 0) {
		onEscort = Math.min(f.escort.hp, result.escortDamage);
		f.escort.hp -= onEscort;
		toBoss -= onEscort;
	}
	let onPlates = 0;
	if (platesUp && result.plateDamage > 0) {
		onPlates = Math.min(f.plateHp, result.plateDamage);
		f.plateHp -= onPlates;
		toBoss -= onPlates;
	}
	toBoss = Math.max(0, toBoss);
	if (toBoss <= 0 && onPlates <= 0 && onEscort <= 0) {
		return;
	}
	const landed = strike(f, toBoss);
	f.events.push({
		amount: Math.round(landed),
		at: iso(t),
		hits: result.hits,
		hp: Math.round(f.hp),
		kind: "damage",
		...(onPlates > 0 ? { plates: Math.round(onPlates) } : {}),
		...(onEscort > 0
			? { escort: Math.round(onEscort), phase: f.escort.phase }
			: {}),
		...resisted,
	});
	if (platesUp && f.plateHp <= 0) {
		f.platesBroken[String(f.phase)] = iso(t);
		note(f, t, { kind: "plates-broken", phase: f.phase });
	}
	const fell = guard && f.escort.hp <= 0 ? f.escort.phase : null;
	if (fell !== null) {
		f.escort.now = null;
		f.escort.hp = 0;
		// Down even if the same hit finishes the boss.
		f.escortsDown[String(fell)] = iso(t);
	}
	afterHit(f, t);
	if (f.defeatedAt === null && guard && fell !== null) {
		bonusHit(f, t, guard.bonus, { kind: "escort-down", phase: fell });
	}
}

/** The day's exposed component counts the tally; broken, it hits. */
function countComponent(
	f: Fight,
	t: number,
	day: number,
	tally: CommunityTally
): void {
	const part = f.parts.get(f.plan.components[day] ?? "");
	if (!part || f.partBroken.has(day)) {
		return;
	}
	const add = countOf(tally.counts, part.stat);
	if (add <= 0) {
		return;
	}
	const sum = (f.partProgress.get(day) ?? 0) + add;
	f.partProgress.set(day, sum);
	if (sum >= Math.max(Number.MIN_VALUE, part.goal)) {
		f.partBroken.set(day, t);
		bonusHit(f, t, part.bonus, {
			componentId: part.id,
			kind: "component-broken",
		});
	}
}

/** Every open order counts the tally; a filled one hits. */
function countOrders(f: Fight, t: number, tally: CommunityTally): void {
	for (const objective of f.plan.objectives) {
		if (
			f.settled.has(objective.key) ||
			t <= Date.parse(objective.opensAt) ||
			t > Date.parse(objective.dueAt)
		) {
			continue;
		}
		const add = countOf(
			tally.counts,
			communityCounterKey(objective.stat, objective.scope)
		);
		if (add <= 0) {
			continue;
		}
		const sum = (f.progress.get(objective.key) ?? 0) + add;
		f.progress.set(objective.key, sum);
		if (sum >= objective.goal) {
			f.settled.set(objective.key, { at: t, status: "done" });
			bonusHit(f, t, objective.damageOnDone, {
				kind: "objective-done",
				objectiveKey: objective.key,
			});
			if (f.defeatedAt !== null) {
				return;
			}
		}
	}
}

/** Plays one tally at t. Stops as soon as the boss is down. */
export function playTally(f: Fight, t: number, tally: CommunityTally): void {
	const { goal } = f;
	const hour = Math.floor((t - 1) / COMMUNITY_HOUR_MS);
	const day = communityDayAt(goal, t - 1);
	const platesUp = Boolean(phaseOf(goal, f.phase).plates) && f.plateHp > 0;
	const shield = shieldFor(f, t, tally);
	const result = communityDamage(
		goal,
		tally.counts,
		{
			crit: inWindow(f.critSpans, t - 1)
				? (goal.critHours?.multiplier ?? 1)
				: 1,
			day,
			escort: f.escort.now,
			hoursLeft: (f.end - t) / COMMUNITY_HOUR_MS,
			phase: f.phase,
			platesUp,
			streak: communityStreakBonus(goal, f.streak.current),
			voteDamage: modifierAt(f, t - 1)?.damageMultiplier ?? 1,
			week: communityWeekAt(goal, t - 1),
		},
		f.plan
	);
	if (f.streakRule) {
		countStreak(
			f,
			hour,
			f.streakRule.stat === "damage"
				? result.base
				: countOf(tally.counts, f.streakRule.stat)
		);
	}
	const resistClass = f.plan.resistClasses[day];
	const resisted =
		result.resisted > 0 && resistClass
			? { resistClass, resisted: Math.round(result.resisted) }
			: {};
	if (shield && shield.popped === null) {
		// Soaked: nothing lands, nothing counts as dealt. The community was
		// not idle, though: the counterattack still counts it for the day.
		f.counter.day += result.total;
		if (result.total > 0) {
			f.events.push({
				amount: 0,
				at: iso(t),
				blocked: Math.round(result.total),
				hits: result.hits,
				hp: Math.round(f.hp),
				kind: "damage",
			});
		}
	} else {
		landDamage(f, t, result, platesUp, resisted);
		if (f.defeatedAt !== null) {
			return;
		}
	}
	countComponent(f, t, day, tally);
	if (f.defeatedAt !== null) {
		return;
	}
	countOrders(f, t, tally);
}
