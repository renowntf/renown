// Community goals: tallies, seeded draws and the plan of a goal (weeks,
// days, orders, windows, ballots). Part of community-goals.ts, which re-exports it.

import { MVM_MISSIONS } from "./mvm-missions";
import {
	COMMUNITY_DAY_MS,
	COMMUNITY_HOUR_MS,
	COMMUNITY_WEEK_MS,
	type CommunityStat,
} from "./community-goals-counters";
import type {
	CommunityGoalDefinition,
	CommunityObjectiveTemplate,
	CommunitySabotageTemplate,
} from "./community-goals-definition";

// ---------- Tallies: what the API counts ----------

/** Counts for one stretch of time, by counter key. `at` is the end of the
 * stretch (the API sends one an hour). Counts are new in that stretch, not
 * running totals. */
export interface CommunityTally {
	at: string;
	counts: Readonly<Record<string, number>>;
}

/** Votes per week (the week number as a string), per option id. */
export type CommunityVotes = Readonly<
	Record<string, Readonly<Record<string, number>>>
>;

// ---------- Draws: the same every time for the same seed ----------

export function hash(text: string): number {
	let value = 0x81_1c_9d_c5;
	for (let index = 0; index < text.length; index++) {
		value ^= text.charCodeAt(index);
		value = Math.imul(value, 0x01_00_01_93) >>> 0;
	}
	return value >>> 0;
}

/** A stream of numbers from 0 to 1 (mulberry32), the same for a seed. */
function randoms(seed: string): () => number {
	let state = hash(seed);
	return () => {
		state = (state + 0x6d_2b_79_f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
	};
}

function shuffled<T>(items: readonly T[], seed: string): T[] {
	const random = randoms(seed);
	const out = [...items];
	for (let index = out.length - 1; index > 0; index--) {
		const other = Math.floor(random() * (index + 1));
		const a = out[index] as T;
		out[index] = out[other] as T;
		out[other] = a;
	}
	return out;
}

/**
 * `count` picks from `pool` for each of `rounds` rounds (weeks or days).
 * Nothing picked one round comes back the next while the pool has enough
 * else to pick.
 */
export function communityRotation(
	pool: readonly string[],
	count: number,
	seed: string,
	rounds: number
): string[][] {
	const unique = [...new Set(pool)];
	const take = Math.max(0, Math.min(Math.floor(count), unique.length));
	const out: string[][] = [];
	let last: string[] = [];
	for (let round = 0; round < rounds; round++) {
		const order = shuffled(unique, `${seed}:${round}`);
		const fresh = order.filter((item) => !last.includes(item));
		const stale = order.filter((item) => last.includes(item));
		const picks = [...fresh, ...stale].slice(0, take);
		out.push(picks);
		last = picks;
	}
	return out;
}

export function ms(value: Date | number | string): number {
	if (value instanceof Date) {
		return value.getTime();
	}
	return typeof value === "number" ? value : Date.parse(value);
}

export function iso(value: number): string {
	return new Date(value).toISOString();
}

export function communityGoalWeeks(goal: CommunityGoalDefinition): number {
	const span = Date.parse(goal.endsAt) - Date.parse(goal.startsAt);
	return Math.max(1, Math.ceil(span / COMMUNITY_WEEK_MS));
}

function goalDays(goal: CommunityGoalDefinition): number {
	const span = Date.parse(goal.endsAt) - Date.parse(goal.startsAt);
	return Math.max(1, Math.ceil(span / COMMUNITY_DAY_MS));
}

function indexAt(
	goal: CommunityGoalDefinition,
	now: Date | number | string,
	size: number
): number {
	const start = Date.parse(goal.startsAt);
	const end = Date.parse(goal.endsAt);
	const at = Math.min(Math.max(ms(now), start), end - 1);
	return Math.max(0, Math.floor((at - start) / size));
}

/** The week of the goal a moment falls in, from 0. */
export function communityWeekAt(
	goal: CommunityGoalDefinition,
	now: Date | number | string
): number {
	return indexAt(goal, now, COMMUNITY_WEEK_MS);
}

/** The day of the goal a moment falls in, from 0. */
export function communityDayAt(
	goal: CommunityGoalDefinition,
	now: Date | number | string
): number {
	return indexAt(goal, now, COMMUNITY_DAY_MS);
}

const MISSION_NAMES = new Map(
	MVM_MISSIONS.map((mission) => [mission.id, mission.name])
);

export function communityMissionName(id: string): string {
	return MISSION_NAMES.get(id) ?? id;
}

export function formatCommunityNumber(value: number): string {
	return Math.round(value).toLocaleString("en-US");
}

/** An order (or a sabotage bulletin) as it runs in one week of one goal. */
export interface CommunityObjective {
	bulletin?: string;
	damageOnDone: number;
	dueAt: string;
	goal: number;
	healOnMiss: number;
	/** `templateId:week`, unique in the goal. */
	key: string;
	kind: "order" | "sabotage";
	missionId?: string;
	opensAt: string;
	/** Sabotage: repairs run this many times faster while it is open. */
	regenMultiplier?: number;
	/** The counter scope it counts: the mission, or the template's scope. */
	scope?: string;
	stat: CommunityStat;
	templateId: string;
	title: string;
	week: number;
}

function fill(template: string, values: Record<string, string>): string {
	return template.replaceAll(/\{(\w+)\}/g, (all, name: string) =>
		name in values ? (values[name] ?? all) : all
	);
}

/** A stretch of hours: a Crit Hour or an ÜberCharge. */
export interface CommunityWindow {
	endsAt: string;
	startsAt: string;
	/** The week of the goal it falls in, from 0. */
	week: number;
}

/** What the seed drew for a goal. */
export interface CommunityGoalPlan {
	/** Each week's two vote options, by id. */
	ballots: readonly (readonly string[])[];
	/** Each day's exposed component id. */
	components: readonly string[];
	/** Every Crit Hour window, in order. */
	critWindows: readonly CommunityWindow[];
	/** Each week's featured missions, per rotating source id. */
	featured: Readonly<Record<string, readonly string[][]>>;
	/** Every order and bulletin of every week. */
	objectives: readonly CommunityObjective[];
	/** Each day's resistant class. */
	resistClasses: readonly string[];
	/** Every ÜberCharge window, in order. */
	uberWindows: readonly CommunityWindow[];
	/** Each day's class weak point. */
	weakClasses: readonly string[];
	weeks: number;
}

/**
 * `count` windows of `length` hours in each week of the goal, at seeded
 * hours. No two touch: there is at least an hour between any two, and
 * between them and `taken`.
 */
function drawWindows(
	goal: CommunityGoalDefinition,
	count: number,
	length: number,
	salt: string,
	taken: readonly { end: number; start: number }[] = []
): { end: number; start: number; week: number }[] {
	const start = Date.parse(goal.startsAt);
	const end = Date.parse(goal.endsAt);
	const hours = Math.max(1, Math.floor(length));
	const want = Math.max(0, Math.floor(count));
	const out: { end: number; start: number; week: number }[] = [];
	if (want === 0 || !(end > start)) {
		return out;
	}
	const busy = [...taken];
	for (let week = 0; week < communityGoalWeeks(goal); week++) {
		const opens = start + week * COMMUNITY_WEEK_MS;
		const closes = Math.min(opens + COMMUNITY_WEEK_MS, end);
		const room = Math.floor((closes - opens) / COMMUNITY_HOUR_MS) - hours;
		if (room < 0) {
			continue;
		}
		const offsets = shuffled(
			Array.from({ length: room + 1 }, (_, index) => index),
			`${goal.seed}:${salt}:${week}`
		);
		const picked: { end: number; start: number; week: number }[] = [];
		for (const offset of offsets) {
			if (picked.length >= want) {
				break;
			}
			const from = opens + offset * COMMUNITY_HOUR_MS;
			const to = from + hours * COMMUNITY_HOUR_MS;
			const clash = busy.some(
				(other) =>
					from < other.end + COMMUNITY_HOUR_MS &&
					other.start < to + COMMUNITY_HOUR_MS
			);
			if (!clash) {
				const window = { end: to, start: from, week };
				picked.push(window);
				busy.push(window);
			}
		}
		out.push(...picked.sort((a, b) => a.start - b.start));
	}
	return out;
}

function asWindows(
	list: readonly { end: number; start: number; week: number }[]
): CommunityWindow[] {
	return list.map((entry) => ({
		endsAt: iso(entry.end),
		startsAt: iso(entry.start),
		week: entry.week,
	}));
}

// Plans are kept per definition: the API works out every merc's damage
// with the same goal, and the draws never change for it.
const plans = new WeakMap<CommunityGoalDefinition, CommunityGoalPlan>();

export function planCommunityGoal(
	goal: CommunityGoalDefinition
): CommunityGoalPlan {
	const kept = plans.get(goal);
	if (kept) {
		return kept;
	}
	const plan = drawPlan(goal);
	plans.set(goal, plan);
	return plan;
}

function drawPlan(goal: CommunityGoalDefinition): CommunityGoalPlan {
	const weeks = communityGoalWeeks(goal);
	const start = Date.parse(goal.startsAt);
	const end = Date.parse(goal.endsAt);
	const byId = new Map(
		[...goal.objectives.pinned, ...goal.objectives.pool].map((entry) => [
			entry.id,
			entry,
		])
	);
	const drawn = communityRotation(
		goal.objectives.pool.map((entry) => entry.id),
		goal.objectives.perWeek,
		`${goal.seed}:orders`,
		weeks
	);
	const sabotagePool = goal.sabotage?.pool ?? [];
	const sabotageDraw = communityRotation(
		sabotagePool.map((entry) => entry.id),
		1,
		`${goal.seed}:sabotage`,
		weeks
	);
	const lastMission = new Map<string, string>();
	const objectives: CommunityObjective[] = [];

	const resolve = (
		template: CommunityObjectiveTemplate,
		week: number,
		opens: number,
		kind: "order" | "sabotage"
	): CommunityObjective => {
		let missionId: string | undefined;
		if (template.missionPool && template.missionPool.length > 0) {
			const order = shuffled(
				[...new Set(template.missionPool)],
				`${goal.seed}:${template.id}:${week}`
			);
			const memo = `${kind}:${template.id}`;
			missionId =
				order.find((mission) => mission !== lastMission.get(memo)) ?? order[0];
			if (missionId) {
				lastMission.set(memo, missionId);
			}
		}
		const weekOpens = start + week * COMMUNITY_WEEK_MS;
		const due = Math.min(
			Math.max(
				opens + COMMUNITY_HOUR_MS,
				weekOpens + Math.max(1, template.dueAfterHours) * COMMUNITY_HOUR_MS
			),
			end
		);
		const words = {
			goal: formatCommunityNumber(template.goal),
			mission: missionId ? communityMissionName(missionId) : "",
		};
		const scope = missionId ?? template.scope;
		const sabotage =
			kind === "sabotage" ? (template as CommunitySabotageTemplate) : null;
		return {
			...(sabotage ? { bulletin: fill(sabotage.bulletin, words) } : {}),
			damageOnDone: template.damageOnDone,
			dueAt: iso(due),
			goal: template.goal,
			healOnMiss: template.healOnMiss,
			key: `${kind === "sabotage" ? "sabotage-" : ""}${template.id}:${week}`,
			kind,
			...(missionId ? { missionId } : {}),
			opensAt: iso(opens),
			...(sabotage ? { regenMultiplier: sabotage.regenMultiplier } : {}),
			...(scope ? { scope } : {}),
			stat: template.stat,
			templateId: template.id,
			title: fill(template.title, words),
			week,
		};
	};

	for (let week = 0; week < weeks; week++) {
		const opens = start + week * COMMUNITY_WEEK_MS;
		if (opens >= end) {
			break;
		}
		const ids = [
			...goal.objectives.pinned.map((entry) => entry.id),
			...(drawn[week] ?? []),
		];
		for (const id of ids) {
			const template = byId.get(id);
			if (template) {
				objectives.push(resolve(template, week, opens, "order"));
			}
		}
		const chance = goal.sabotage?.chance ?? 0;
		const roll = randoms(`${goal.seed}:sabotage-roll:${week}`)();
		const pick = sabotagePool.find(
			(entry) => entry.id === sabotageDraw[week]?.[0]
		);
		if (pick && roll < chance) {
			const at = opens + Math.max(0, pick.opensAfterHours) * COMMUNITY_HOUR_MS;
			if (at < end) {
				objectives.push(resolve(pick, week, at, "sabotage"));
			}
		}
	}

	const featured: Record<string, string[][]> = {};
	for (const source of goal.sources) {
		if (source.rotate) {
			featured[source.id] = communityRotation(
				source.rotate.pool,
				source.rotate.count,
				`${goal.seed}:${source.id}`,
				weeks
			);
		}
	}
	const ballots = goal.vote
		? communityRotation(
				goal.vote.pool.map((option) => option.id),
				2,
				`${goal.seed}:vote`,
				weeks
			)
		: [];
	const weakClasses = goal.classWeakPoint
		? communityRotation(
				goal.classWeakPoint.classes,
				1,
				`${goal.seed}:class`,
				goalDays(goal)
			).map((picks) => picks[0] ?? "")
		: [];
	const days = goalDays(goal);
	const resistClasses: string[] = [];
	if (goal.classResistance) {
		const classes = [...new Set(goal.classResistance.classes)];
		for (let day = 0; day < days; day++) {
			const order = shuffled(classes, `${goal.seed}:resist:${day}`);
			const weak = weakClasses[day];
			const before = resistClasses[day - 1];
			resistClasses.push(
				order.find((cls) => cls !== weak && cls !== before) ??
					order.find((cls) => cls !== weak) ??
					""
			);
		}
	}
	const components = goal.components
		? communityRotation(
				goal.components.pool.map((part) => part.id),
				1,
				`${goal.seed}:component`,
				days
			).map((picks) => picks[0] ?? "")
		: [];
	const crits = goal.critHours
		? drawWindows(goal, goal.critHours.perWeek, goal.critHours.hours, "crit")
		: [];
	const ubers = goal.uber
		? drawWindows(goal, goal.uber.perWeek, goal.uber.hours, "uber", crits)
		: [];
	return {
		ballots,
		components,
		critWindows: asWindows(crits),
		featured,
		objectives,
		resistClasses,
		uberWindows: asWindows(ubers),
		weakClasses,
		weeks,
	};
}

/** The vote's winner: most votes, a tie to the first option, no votes no
 * winner. */
export function communityVoteWinner(
	options: readonly string[],
	counts: Readonly<Record<string, number>> | undefined
): string | null {
	let best: string | null = null;
	let most = 0;
	for (const id of options) {
		const value = counts?.[id] ?? 0;
		if (Number.isFinite(value) && value > most) {
			best = id;
			most = value;
		}
	}
	return best;
}
