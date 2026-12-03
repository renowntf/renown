// Community goals: the fight's answer types and the helpers the fight uses.
// Part of community-goals.ts, which re-exports it.

import type { CommunityStat } from "./community-goals-counters";
import type { CommunityHit } from "./community-goals-damage";
import type {
	CommunityGoalDefinition,
	CommunityVoteOption,
} from "./community-goals-definition";
import type {
	CommunityObjective,
	CommunityTally,
	CommunityWindow,
} from "./community-goals-plan";

// ---------- The fight ----------

export type CommunityGoalStatus =
	| "active"
	| "defeated"
	| "escaped"
	| "upcoming";

export type CommunityEventKind =
	| "component-broken"
	| "counterattack"
	| "crit-hours"
	| "damage"
	| "defeated"
	| "escaped"
	| "escort"
	| "escort-down"
	| "killstreak"
	| "killstreak-ended"
	| "objective-done"
	| "objective-missed"
	| "phase"
	| "plates-broken"
	| "repair"
	| "sabotage"
	| "second-wind"
	| "second-wind-stopped"
	| "start"
	| "uber"
	| "uber-faded"
	| "uber-popped"
	| "vote";

export interface CommunityGoalEvent {
	/** HP off (damage, objective-done) or back on (repair, objective-missed). */
	amount: number;
	at: string;
	/** Damage an ÜberCharge soaked: the hit did nothing. */
	blocked?: number;
	/** For "component-broken": the component's id. */
	componentId?: string;
	/** For "counterattack": the damage the day dealt. */
	dayDamage?: number;
	/** Damage that went into the healer escort instead of the boss. */
	escort?: number;
	hits?: readonly CommunityHit[];
	/** HP after it. */
	hp: number;
	kind: CommunityEventKind;
	/** For "second-wind-stopped": the filled order that stopped it. */
	objectiveKey?: string;
	/** For "vote": the winning option. */
	optionId?: string;
	/** Overkill past 0, on "defeated". */
	overkill?: number;
	/** The phase, or for escort events and escort damage the escort's. */
	phase?: number;
	/** Damage that went into plates instead of the boss. */
	plates?: number;
	/** The resistant class that took `resisted` off. */
	resistClass?: string;
	resisted?: number;
	/** For killstreak events: hours in a row. */
	streak?: number;
	/** For "crit-hours" and "uber": when it ends. */
	until?: string;
}

export type CommunityObjectiveStatus =
	| "done"
	| "missed"
	| "open"
	| "upcoming"
	| "void";

export interface CommunityObjectiveState extends CommunityObjective {
	progress: number;
	/** When it was filled or missed. */
	settledAt: string | null;
	status: CommunityObjectiveStatus;
}

export interface CommunityBallot {
	closesAt: string;
	counts: Readonly<Record<string, number>>;
	open: boolean;
	options: readonly CommunityVoteOption[];
	week: number;
	winner: string | null;
}

export interface CommunityGoalState {
	/** The moment it was worked out for. */
	asOf: string;
	/** This week's vote, if the goal has one. */
	ballot: CommunityBallot | null;
	/** Count and damage per hit id over the whole fight. */
	bySource: Readonly<Record<string, { count: number; damage: number }>>;
	/** Damage that landed on the boss (overkill not counted), orders
	 * included, plates not. */
	damageDealt: number;
	defeatedAt: string | null;
	/** Newest first, at most `eventLimit`. */
	events: readonly CommunityGoalEvent[];
	/** This week's featured missions, per rotating source id. */
	featured: Readonly<Record<string, readonly string[]>>;
	goalId: string;
	hp: number;
	maxHp: number;
	/** The vote option in effect now. */
	modifier: CommunityVoteOption | null;
	/** Orders and bulletins so far and this week's, in week order. Bulletins
	 * show only once open. */
	objectives: readonly CommunityObjectiveState[];
	/** Damage past 0 HP on the final hit. */
	overkill: number;
	/** HP missed orders gave back. */
	penalties: number;
	phase: number;
	/** When each phase began, phase 0 at the start. */
	phaseHistory: readonly { at: string; phase: number }[];
	/** The plates of the phase now, while they stand. */
	plates: { hp: number; max: number; name: string } | null;
	/** Phase index (as a string) to when its plates broke. */
	platesBroken: Readonly<Record<string, string>>;
	/** Repair rate now, after every multiplier; 0 when not active. */
	regenPerHour: number;
	/** HP repaired by the hour. */
	repaired: number;
	status: CommunityGoalStatus;
	/** Today's class weak point. */
	weakClass: string | null;
	week: number;
	weeks: number;
	// The parts below are null when the goal does not have them.
	/** Today's exposed component. */
	component: CommunityComponentState | null;
	counterattack: CommunityCounterattackState | null;
	critHours: CommunityCritHoursState | null;
	/** The healer escort while it stands. */
	escort: CommunityEscortState | null;
	/** Phase index (as a string) of each escort to when it fell. */
	escortsDown: Readonly<Record<string, string>>;
	killstreak: CommunityKillstreakState | null;
	/** Today's resistant class. */
	resistClass: string | null;
	secondWind: CommunitySecondWindState | null;
	uber: CommunityUberState | null;
}

export interface CommunityComponentState {
	bonus: number;
	/** When it broke today, else null. */
	brokenAt: string | null;
	/** When today ends, and the component with it. */
	endsAt: string;
	goal: number;
	id: string;
	name: string;
	progress: number;
	stat: CommunityStat;
}

export interface CommunityCounterattackState {
	/** Quiet days so far. */
	count: number;
	heal: number;
	/** HP the counterattacks repaired. */
	healed: number;
	minDamage: number;
	name: string;
	/** Damage today (UTC) so far. */
	today: number;
}

export interface CommunityCritHoursState {
	/** The Crit Hour running now. */
	active: { endsAt: string; startsAt: string } | null;
	multiplier: number;
	name: string;
	/** This week's: every one if the goal lists them in advance, else the
	 * ones that have started. */
	windows: readonly { endsAt: string; startsAt: string }[];
}

export interface CommunityEscortState {
	healPerHour: number;
	hp: number;
	maxHp: number;
	name: string;
	/** The phase that called it in. */
	phase: number;
}

export interface CommunityKillstreakState {
	best: number;
	/** Hours in a row so far (the hour running now not yet counted). */
	current: number;
	/** When the bonus changed, for mercs' own damage. */
	history: readonly { at: string; bonus: number }[];
	/** What this hour needs to keep the streak going, and has so far. */
	hourGoal: number;
	hourProgress: number;
	/** Damage multiplier now: 1.25 for +25%. */
	multiplier: number;
	name: string;
	stat: CommunityStat | "damage";
}

export interface CommunitySecondWindState {
	/** When it went off or was stopped. */
	at: string | null;
	below: number;
	healTo: number;
	/** HP it repaired. */
	healed: number;
	name: string;
	/** The pinned order that stops it. */
	orderId: string | null;
	status: "armed" | "stopped" | "used";
}

export interface CommunityUberState {
	/** The ÜberCharge up now. */
	active: {
		endsAt: string;
		goal: number;
		progress: number;
		startsAt: string;
	} | null;
	label: string;
	name: string;
	/** Every one so far (not those to come), for mercs' own damage. */
	windows: readonly {
		endsAt: string;
		goal: number;
		poppedAt: string | null;
		progress: number;
		startsAt: string;
	}[];
}

export type Moment =
	| { kind: 0; t: number; tally: CommunityTally }
	| { kind: 1; objective: CommunityObjective; t: number }
	| { kind: 2; t: number }
	| { kind: 3; objective: CommunityObjective; t: number }
	| { kind: 4; t: number; week: number }
	| { index: number; kind: 5; t: number }
	| { index: number; kind: 6; t: number }
	| { index: number; kind: 7; t: number };

export const KILLSTREAK_NAME = "Killstreak";
export const CRIT_NAME = "Crit Hours";
export const UBER_NAME = "ÜberCharge";
export const SECOND_WIND_NAME = "Second Wind";
export const COUNTERATTACK_NAME = "Gray Mann counterattacks";

/** Is `at` in one of the windows. */
export function inWindow(
	windows: readonly { end: number; start: number }[],
	at: number
) {
	for (const window of windows) {
		if (window.start <= at && at < window.end) {
			return window;
		}
	}
	return null;
}

export function spans(windows: readonly CommunityWindow[]) {
	return windows.map((window) => ({
		end: Date.parse(window.endsAt),
		start: Date.parse(window.startsAt),
	}));
}

/** The killstreak bonus `hours` in a row give. */
export function communityStreakBonus(
	goal: CommunityGoalDefinition,
	hours: number
): number {
	const rule = goal.killstreak;
	if (!rule || hours <= 0) {
		return 0;
	}
	const bonus = Math.min(
		Math.max(0, rule.max),
		Math.max(0, Math.floor(hours)) * Math.max(0, rule.step)
	);
	// No float dust: 3 x 0.05 is 0.15, not 0.15000000000000002.
	return Math.round(bonus * 10_000) / 10_000;
}
