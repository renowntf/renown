// Community goals: damage from one hit. Part of community-goals.ts, which re-exports it.

import { communityCounterKey } from "./community-goals-counters";
import type {
	CommunityEscort,
	CommunityGoalDefinition,
	CommunityPhase,
} from "./community-goals-definition";
import {
	type CommunityGoalPlan,
	ms,
	planCommunityGoal,
} from "./community-goals-plan";

// ---------- Damage ----------

export interface CommunityHit {
	count: number;
	damage: number;
	/** A source id, `class:<class>` for the class weak point's extra,
	 * `last-stand`, `crit-hour` for a Crit Hour's extra or `killstreak` for
	 * the streak's. */
	sourceId: string;
}

export function countOf(counts: Readonly<Record<string, number>>, key: string) {
	const value = counts[key];
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? value
		: 0;
}

export function phaseOf(
	goal: CommunityGoalDefinition,
	index: number
): CommunityPhase {
	return (
		goal.phases[index] ??
		goal.phases[0] ?? {
			armor: 1,
			at: 1,
			line: "",
			name: "",
			regenMultiplier: 1,
		}
	);
}

/** Where the fight stood when some counts came in. */
export interface CommunityDamageContext {
	/** A Crit Hour's multiplier in effect (1 or unset: none). */
	crit?: number;
	/** Day of the goal, for the class weak point and resistant class. */
	day?: number;
	/** The healer escort standing, if any: its sources' damage goes into it. */
	escort?: CommunityEscort | null;
	/** Hours left in the goal, for a Last Stand with finalHours. */
	hoursLeft?: number;
	phase: number;
	/** The phase's plates still stand. */
	platesUp?: boolean;
	/** The killstreak bonus in effect: 0.25 for +25%. */
	streak?: number;
	/** The vote's damage multiplier in effect. */
	voteDamage?: number;
	week: number;
}

/** What some counts deal, before it is split between the escort, the
 * plates and the boss. */
export interface CommunityDamageResult {
	/** Damage before Crit Hours and the killstreak (for a killstreak counted
	 * in damage). */
	base: number;
	/** The part from the escort's sources, for the escort. */
	escortDamage: number;
	hits: CommunityHit[];
	/** The part from the plates' sources, for the plates. */
	plateDamage: number;
	/** Damage the resistant class took off. */
	resisted: number;
	total: number;
}

/**
 * The damage some counts deal. `plateDamage` and `escortDamage` are the
 * parts for the plates and the escort (included in `total`); the caller
 * takes them off those, not the boss.
 *
 * Order of operations, each step on what the one before left:
 * 1. Each source: count x weight x the phase's weak point x armour x the
 *    vote's multiplier x the plates' otherShare (while plates stand, for
 *    sources that do not break them). Rounded per source.
 * 2. Class weak point: counts by that class add (multiplier - 1) of step 1,
 *    as the `class:<class>` hit.
 * 3. Resistant class: counts by that class take (1 - multiplier) of step 1
 *    off the source's own hit (reported in `resisted`).
 * 4. Last Stand: its stat's count x bonus, past armour.
 * 5. Crit Hour: the sum so far (`base`) x (multiplier - 1), as `crit-hour`.
 * 6. Killstreak: (base + crit) x the streak bonus, as `killstreak`.
 * 7. The escort's and the plates' shares grow with steps 5 and 6.
 * The caller then applies, in computeCommunityGoal: an ÜberCharge (the
 * whole hit does nothing), the escort (its share, up to its HP), the plates
 * (their share, up to their HP), and the rest to the boss.
 */
export function communityDamage(
	goal: CommunityGoalDefinition,
	counts: Readonly<Record<string, number>>,
	context: CommunityDamageContext,
	plan: CommunityGoalPlan = planCommunityGoal(goal)
): CommunityDamageResult {
	const phase = phaseOf(goal, context.phase);
	const plates = context.platesUp ? phase.plates : undefined;
	const escort = context.escort ?? undefined;
	const weakClass =
		goal.classWeakPoint && context.day !== undefined
			? plan.weakClasses[context.day]
			: undefined;
	const classExtra = Math.max(0, (goal.classWeakPoint?.multiplier ?? 1) - 1);
	const resistClass =
		goal.classResistance && context.day !== undefined
			? plan.resistClasses[context.day] || undefined
			: undefined;
	const resistCut = Math.min(
		1,
		Math.max(0, 1 - (goal.classResistance?.multiplier ?? 1))
	);
	const vote = Math.max(0, context.voteDamage ?? 1);
	const hits: CommunityHit[] = [];
	let total = 0;
	let plateDamage = 0;
	let escortDamage = 0;
	let resisted = 0;
	let classCount = 0;
	let classDamage = 0;
	for (const source of goal.sources) {
		const scopes: (string | undefined)[] = source.rotate
			? [...(plan.featured[source.id]?.[context.week] ?? [])]
			: [source.missionId];
		let count = 0;
		let played = 0;
		let resisting = 0;
		for (const scope of scopes) {
			count += countOf(counts, communityCounterKey(source.stat, scope));
			if (weakClass) {
				played += countOf(
					counts,
					communityCounterKey(source.stat, scope, weakClass)
				);
			}
			if (resistClass) {
				resisting += countOf(
					counts,
					communityCounterKey(source.stat, scope, resistClass)
				);
			}
		}
		if (count <= 0 || source.weight <= 0) {
			continue;
		}
		const onEscort = escort?.sources.includes(source.id) ?? false;
		// The escort stands in front: a source it takes never also counts for
		// the plates (an escort from an earlier phase can meet later plates),
		// so no damage is taken off the boss twice.
		const breaks = plates?.sources.includes(source.id) ?? false;
		const onPlates = breaks && !onEscort;
		const share = plates && !breaks ? Math.max(0, plates.otherShare) : 1;
		const each =
			source.weight *
			(phase.weakPoints?.[source.id] ?? 1) *
			Math.max(0, phase.armor) *
			vote *
			share;
		const full = Math.round(count * each);
		const cut = Math.min(
			full,
			Math.round(Math.min(resisting, count) * each * resistCut)
		);
		const damage = full - cut;
		const extra = Math.round(Math.min(played, count) * each * classExtra);
		resisted += cut;
		if (damage > 0) {
			hits.push({ count, damage, sourceId: source.id });
			total += damage;
			if (onPlates) {
				plateDamage += damage;
			}
			if (onEscort) {
				escortDamage += damage;
			}
		}
		if (extra > 0) {
			classCount += Math.min(played, count);
			classDamage += extra;
			total += extra;
			if (onPlates) {
				plateDamage += extra;
			}
			if (onEscort) {
				escortDamage += extra;
			}
		}
	}
	if (weakClass && classDamage > 0) {
		hits.push({
			count: classCount,
			damage: classDamage,
			sourceId: `class:${weakClass}`,
		});
	}
	const stand = phase.lastStand;
	if (
		stand &&
		(stand.finalHours === undefined ||
			(context.hoursLeft !== undefined &&
				context.hoursLeft <= stand.finalHours))
	) {
		const count = countOf(counts, stand.stat);
		const damage = Math.round(count * Math.max(0, stand.bonus));
		if (damage > 0) {
			hits.push({ count, damage, sourceId: "last-stand" });
			total += damage;
		}
	}
	const base = total;
	const crit = Math.round(base * Math.max(0, (context.crit ?? 1) - 1));
	if (crit > 0) {
		hits.push({ count: 1, damage: crit, sourceId: "crit-hour" });
	}
	const streak = Math.round((base + crit) * Math.max(0, context.streak ?? 0));
	if (streak > 0) {
		hits.push({ count: 1, damage: streak, sourceId: "killstreak" });
	}
	total = base + crit + streak;
	if (base > 0 && total !== base) {
		plateDamage = Math.round((plateDamage * total) / base);
		escortDamage = Math.round((escortDamage * total) / base);
	}
	return { base, escortDamage, hits, plateDamage, resisted, total };
}

/** The Crit Hour multiplier for a tally at `t` (it counts in the hour
 * before t). 1 outside them. */
export function communityCritAt(
	goal: CommunityGoalDefinition,
	t: Date | number | string,
	plan: CommunityGoalPlan = planCommunityGoal(goal)
): number {
	if (!goal.critHours) {
		return 1;
	}
	const at = ms(t) - 1;
	for (const window of plan.critWindows) {
		if (Date.parse(window.startsAt) <= at && at < Date.parse(window.endsAt)) {
			return Math.max(0, goal.critHours.multiplier);
		}
	}
	return 1;
}
