// Community goals: the fight as computeCommunityGoal replays it. One record
// holds everything that changes while the tallies play out (health, phase,
// orders, the optional parts), and the steps every moment shares: repairs,
// phases, hits, Second Wind and defeat. Not re-exported.

import {
	COMMUNITY_HOUR_MS,
	COMMUNITY_WEEK_MS,
	communityCounterKey,
} from "./community-goals-counters";
import { phaseOf } from "./community-goals-damage";
import type {
	CommunityComponent,
	CommunityEscort,
	CommunityGoalDefinition,
	CommunityKillstreak,
	CommunityVoteOption,
} from "./community-goals-definition";
import {
	type CommunityGoalPlan,
	type CommunityObjective,
	type CommunityVotes,
	communityVoteWinner,
	communityWeekAt,
	iso,
	ms,
	planCommunityGoal,
} from "./community-goals-plan";
import { type CommunityGoalEvent, spans } from "./community-goals-state";

/** An event's own fields, without the amount, time and health. */
export type FightNote = Omit<CommunityGoalEvent, "amount" | "at" | "hp">;

/** An ÜberCharge window as the fight plays it. */
export interface FightUber {
	end: number;
	popped: number | null;
	progress: number;
	start: number;
	started: boolean;
}

export interface Fight {
	/** The moment the answer is for. */
	readonly at: number;
	readonly bySource: Record<string, { count: number; damage: number }>;
	readonly counter: { count: number; day: number; healed: number };
	readonly critSpans: readonly { end: number; start: number }[];
	dealt: number;
	defeatedAt: number | null;
	readonly end: number;
	readonly escort: { hp: number; now: CommunityEscort | null; phase: number };
	readonly escortsDown: Record<string, string>;
	readonly events: CommunityGoalEvent[];
	readonly featured: Record<string, readonly string[]>;
	readonly goal: CommunityGoalDefinition;
	hp: number;
	/** Repairs are counted up to here. */
	last: number;
	readonly limit: number;
	readonly max: number;
	readonly opened: Set<string>;
	overkill: number;
	readonly partBroken: Map<number, number>;
	readonly partProgress: Map<number, number>;
	readonly parts: ReadonlyMap<string, CommunityComponent>;
	penalties: number;
	pendingRepair: number;
	phase: number;
	readonly phaseHistory: { at: string; phase: number }[];
	readonly plan: CommunityGoalPlan;
	plateHp: number;
	readonly platesBroken: Record<string, string>;
	readonly progress: Map<string, number>;
	repaired: number;
	readonly sabotages: readonly CommunityObjective[];
	readonly settled: Map<string, { at: number; status: "done" | "missed" }>;
	readonly start: number;
	readonly streak: {
		best: number;
		current: number;
		/** The hour (index since 1970) counting now, and its count. */
		hour: number;
		hourCount: number;
		/** The last hour that kept the streak. */
		lastHour: number;
	};
	readonly streakEvery: number;
	readonly streakHistory: { at: string; bonus: number }[];
	readonly streakRule: CommunityKillstreak | undefined;
	readonly uberKey: string;
	readonly ubers: FightUber[];
	readonly voteOptions: ReadonlyMap<string, CommunityVoteOption>;
	readonly votes: CommunityVotes | undefined;
	readonly week: number;
	readonly wind: {
		at: number | null;
		healed: number;
		status: "armed" | "stopped" | "used";
	};
	readonly winners: readonly (string | null)[];
}

/** The fight before any tally: full health, phase 0, every part idle. */
export function startFight(
	goal: CommunityGoalDefinition,
	now: Date | number | string,
	options: { eventLimit?: number; votes?: CommunityVotes }
): Fight {
	const plan = planCommunityGoal(goal);
	const start = Date.parse(goal.startsAt);
	const at = ms(now);
	const max = Math.max(1, goal.maxHp);
	const week = communityWeekAt(goal, at);
	const featured: Record<string, readonly string[]> = {};
	for (const [id, weeks] of Object.entries(plan.featured)) {
		featured[id] = weeks[week] ?? [];
	}
	return {
		at,
		bySource: {},
		counter: { count: 0, day: 0, healed: 0 },
		critSpans: spans(plan.critWindows),
		dealt: 0,
		defeatedAt: null,
		end: Date.parse(goal.endsAt),
		escort: { hp: 0, now: null, phase: 0 },
		escortsDown: {},
		events: [],
		featured,
		goal,
		hp: max,
		last: start,
		limit: options.eventLimit ?? 50,
		max,
		opened: new Set(),
		overkill: 0,
		partBroken: new Map(),
		partProgress: new Map(),
		parts: new Map(
			(goal.components?.pool ?? []).map((part) => [part.id, part])
		),
		penalties: 0,
		pendingRepair: 0,
		phase: 0,
		phaseHistory: [{ at: iso(start), phase: 0 }],
		plan,
		plateHp: 0,
		platesBroken: {},
		progress: new Map(),
		repaired: 0,
		sabotages: plan.objectives.filter((entry) => entry.kind === "sabotage"),
		settled: new Map(),
		start,
		streak: {
			best: 0,
			current: 0,
			hour: -1,
			hourCount: 0,
			lastHour: Number.NEGATIVE_INFINITY,
		},
		streakEvery: Math.max(1, Math.floor(goal.killstreak?.announceEvery ?? 5)),
		streakHistory: [],
		streakRule: goal.killstreak,
		uberKey: goal.uber
			? communityCounterKey(goal.uber.stat, undefined, goal.uber.class)
			: "",
		ubers: spans(plan.uberWindows).map((window) => ({
			...window,
			popped: null,
			progress: 0,
			started: false,
		})),
		voteOptions: new Map(
			(goal.vote?.pool ?? []).map((option) => [option.id, option])
		),
		votes: options.votes,
		week,
		winners: plan.ballots.map((ballot, w) =>
			communityVoteWinner(ballot, options.votes?.[String(w)])
		),
		wind: { at: null, healed: 0, status: "armed" },
	};
}

/** When week `w`'s vote closes. */
export function voteCloses(f: Fight, w: number): number {
	return Math.min(
		f.start +
			w * COMMUNITY_WEEK_MS +
			Math.max(0, f.goal.vote?.hours ?? 0) * COMMUNITY_HOUR_MS,
		f.end
	);
}

/** The vote option in effect at t. */
export function modifierAt(f: Fight, t: number): CommunityVoteOption | null {
	if (!f.goal.vote || t < f.start) {
		return null;
	}
	const w = communityWeekAt(f.goal, t);
	const winner = f.winners[w];
	return winner && t >= voteCloses(f, w)
		? (f.voteOptions.get(winner) ?? null)
		: null;
}

/** Repairs an hour at t: the phase's, the vote's and open sabotage's rate,
 * and the escort's Medics on top. */
export function rateAt(f: Fight, t: number): number {
	let rate = f.goal.regenPerHour * phaseOf(f.goal, f.phase).regenMultiplier;
	rate *= modifierAt(f, t)?.regenMultiplier ?? 1;
	for (const sabotage of f.sabotages) {
		if (
			Date.parse(sabotage.opensAt) <= t &&
			t < Date.parse(sabotage.dueAt) &&
			!f.settled.has(sabotage.key)
		) {
			rate *= sabotage.regenMultiplier ?? 1;
		}
	}
	// The escort's Medics heal on top, whatever the crew is doing.
	return Math.max(0, rate) + Math.max(0, f.escort.now?.healPerHour ?? 0);
}

/** Logs an event of no amount at t, with the health as it is. */
export function note(f: Fight, t: number, event: FightNote): void {
	f.events.push({ amount: 0, at: iso(t), hp: Math.round(f.hp), ...event });
}

export function repairTo(f: Fight, t: number): void {
	if (f.hp <= 0 || t <= f.last) {
		f.last = Math.max(f.last, t);
		return;
	}
	const add = Math.min(
		f.max - f.hp,
		(rateAt(f, f.last) * (t - f.last)) / COMMUNITY_HOUR_MS
	);
	if (add > 0) {
		f.hp += add;
		f.repaired += add;
		f.pendingRepair += add;
	}
	f.last = t;
}

/** Logs the repairs since the last log. */
export function flushRepair(f: Fight, t: number): void {
	const amount = Math.round(f.pendingRepair);
	f.pendingRepair = 0;
	if (amount > 0) {
		f.events.push({ amount, at: iso(t), hp: Math.round(f.hp), kind: "repair" });
	}
}

/** Puts up the plates of phase `index` and calls in its escort; true when
 * an escort came. */
export function armPhase(f: Fight, index: number): boolean {
	const next = f.goal.phases[index];
	f.plateHp = next?.plates ? Math.max(0, next.plates.hp) : 0;
	if (!next?.escort) {
		return false;
	}
	f.escort.now = next.escort;
	f.escort.hp = Math.max(0, next.escort.hp);
	f.escort.phase = index;
	return true;
}

/** Phases health has fallen to; `low` is the lowest it fell this hit (a
 * Second Wind heals after the fall). */
function checkPhase(f: Fight, t: number, low = f.hp): void {
	let called: number | null = null;
	for (let index = f.phase + 1; index < f.goal.phases.length; index++) {
		const next = f.goal.phases[index];
		if (next && low <= next.at * f.max) {
			f.phase = index;
			if (armPhase(f, index)) {
				called = index;
			}
			f.phaseHistory.push({ at: iso(t), phase: f.phase });
			note(f, t, { kind: "phase", phase: f.phase });
		}
	}
	if (called !== null) {
		note(f, t, { kind: "escort", phase: called });
	}
}

/** The key of a filled order that stops the Second Wind, if any. */
function pulledBy(f: Fight): string | null {
	const id = f.goal.secondWind?.orderId;
	if (!id) {
		return null;
	}
	for (const objective of f.plan.objectives) {
		if (
			objective.kind === "order" &&
			objective.templateId === id &&
			f.settled.get(objective.key)?.status === "done"
		) {
			return objective.key;
		}
	}
	return null;
}

/** Takes `amount` off the boss; what landed. */
export function strike(f: Fight, amount: number): number {
	const landed = Math.min(f.hp, amount);
	f.hp -= landed;
	f.dealt += landed;
	if (f.hp <= 0) {
		f.overkill = Math.max(0, amount - landed);
	}
	return landed;
}

/** After a hit lands: Second Wind, then defeat, then phases. */
export function afterHit(f: Fight, t: number): void {
	const low = f.hp;
	const rule = f.goal.secondWind;
	if (rule && f.wind.status === "armed" && f.hp <= rule.below * f.max) {
		f.wind.at = t;
		const key = pulledBy(f);
		if (key) {
			f.wind.status = "stopped";
			f.events.push({
				amount: 0,
				at: iso(t),
				hp: Math.round(Math.max(0, f.hp)),
				kind: "second-wind-stopped",
				objectiveKey: key,
			});
		} else {
			f.wind.status = "used";
			const floor = Math.max(0, f.hp);
			const add = Math.max(0, Math.min(f.max, rule.healTo * f.max) - floor);
			f.hp = floor + add;
			f.wind.healed = add;
			f.overkill = 0;
			f.events.push({
				amount: Math.round(add),
				at: iso(t),
				hp: Math.round(f.hp),
				kind: "second-wind",
			});
		}
	}
	if (f.hp <= 0) {
		f.hp = 0;
		f.defeatedAt = t;
		flushRepair(f, t);
		note(f, t, { kind: "defeated", overkill: Math.round(f.overkill) });
		return;
	}
	checkPhase(f, t, Math.min(f.hp, Math.max(0, low)));
}

/** A hit past armour (an order, a component, the escort's fall). */
export function bonusHit(
	f: Fight,
	t: number,
	amount: number,
	event: FightNote
): void {
	const landed = strike(f, Math.max(0, amount));
	f.counter.day += Math.max(0, amount);
	f.events.push({
		amount: Math.round(landed),
		at: iso(t),
		hp: Math.round(f.hp),
		...event,
	});
	afterHit(f, t);
}

/** Heals the boss by `heal`, never past max; what it healed. */
export function heal(f: Fight, amount: number): number {
	const add = Math.max(0, Math.min(f.max - f.hp, amount));
	f.hp += add;
	return add;
}
