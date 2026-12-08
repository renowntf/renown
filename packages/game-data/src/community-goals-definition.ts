// Community goals: the definition types, what Admin edits. Part of community-goals.ts, which re-exports it.

import type { SeasonalThemeId } from "./seasonal-themes";
import type {
	CommunityGoalCadence,
	CommunityStat,
} from "./community-goals-counters";

// ---------- The definition: what Admin edits ----------

export interface CommunityBoss {
	/** Item art under /assets/renown/cosmetics/ for the nameplate, such as
	 * "festive/bmoc.webp". The site hides any that fail to load, and the
	 * hat's icon unless the boss wears the hat (the web's boss-hat.ts). */
	badges?: readonly string[];
	/** Shown under the name. */
	epithet: string;
	/** One or two lines in TF2's voice. */
	flavour: string;
	/** The robot's name in the feed and on the page. */
	name: string;
	/** The roster robot (MVM_ROBOTS id) whose model and icon it uses. */
	robotId: string;
	/** The name on the health bar, TF2 boss style. */
	title: string;
}

export interface CommunityDamageSource {
	id: string;
	/** What it is on the damage table: "Robots destroyed". */
	label: string;
	/** Only this mission's (or playlist's) counter, if set. */
	missionId?: string;
	/** Featured missions: each week the seed picks `count` from `pool`, and
	 * clears of those missions deal this source's damage. */
	rotate?: { count: number; pool: readonly string[] };
	stat: CommunityStat;
	/** [one, many], for the feed: ["robot", "robots"]. */
	unit: readonly [string, string];
	/** For the feed: "destroyed". */
	verb: string;
	/** HP off the boss per count, before phase armour and weak points. */
	weight: number;
}

export interface CommunityVoiceLine {
	/** "The Administrator", "Gray Mann". */
	by: string;
	line: string;
}

/** Plates soak a phase: only `sources` break them, and until they break
 * every other source deals `otherShare` of its damage. */
export interface CommunityPlates {
	hp: number;
	name: string;
	otherShare: number;
	sources: readonly string[];
}

/** Each count of `stat` deals `bonus` more, past armour, while the phase
 * runs (in the goal's last `finalHours`, if set). */
export interface CommunityLastStand {
	bonus: number;
	finalHours?: number;
	name: string;
	stat: CommunityStat;
}

/** A healer escort a phase calls in (the first phase's arrives with the
 * fight). It has its own health bar that only `sources` hurt (their damage
 * goes into it first, like plates, and what is left over hits the boss).
 * While it stands the boss repairs `healPerHour` more. It stays until
 * destroyed, even into later phases, unless a later phase calls in a new
 * escort in its place. */
export interface CommunityEscort {
	/** Damage to the boss when it falls, past armour. */
	bonus: number;
	healPerHour: number;
	hp: number;
	/** "Medic Bot Squad". */
	name: string;
	sources: readonly string[];
}

export interface CommunityPhase {
	/** Share of damage it takes: 1 all of it, 0.8 a fifth less. */
	armor: number;
	/** Starts when health falls to this share of max HP. The first is 1. */
	at: number;
	/** A healer escort called in when the phase starts. */
	escort?: CommunityEscort;
	lastStand?: CommunityLastStand;
	/** What changed, one line in TF2's voice. */
	line: string;
	name: string;
	/** Missed orders heal this many times their penalty. Default 1. */
	penaltyMultiplier?: number;
	plates?: CommunityPlates;
	/** Repairs run this many times the base rate. */
	regenMultiplier: number;
	/** Said in the feed when the phase starts. */
	voice?: CommunityVoiceLine;
	/** Damage source id to damage multiplier: where it is weak. */
	weakPoints?: Readonly<Record<string, number>>;
}

/** An order the community must fill by a deadline in its week. */
export interface CommunityObjectiveTemplate {
	/** Damage when filled, past any armour. */
	damageOnDone: number;
	/** Deadline, in hours after the week opens. Capped at the goal's end. */
	dueAfterHours: number;
	goal: number;
	/** HP the boss repairs when the deadline passes unfilled. */
	healOnMiss: number;
	id: string;
	/** One mission from here each week, named as {mission} in the title. */
	missionPool?: readonly string[];
	/** A fixed scope instead: a mission id or a playlist ("expeditions"). */
	scope?: string;
	stat: CommunityStat;
	/** "Clear {mission} {goal} times". */
	title: string;
}

/** A Mann Co. bulletin: from `opensAfterHours` into the week until its
 * deadline, repairs run `regenMultiplier` times faster unless the community
 * fills the order. Nobody sees it coming: it is not shown before it opens. */
export interface CommunitySabotageTemplate extends CommunityObjectiveTemplate {
	/** The bulletin, with {goal} and {mission} as in the title. */
	bulletin: string;
	opensAfterHours: number;
	regenMultiplier: number;
}

/** One side of the weekly vote. It holds from the end of voting to the end
 * of the week. */
export interface CommunityVoteOption {
	damageMultiplier: number;
	id: string;
	line: string;
	name: string;
	regenMultiplier: number;
}

/** Killstreak: hours in a row with at least `min` of `stat` (or of damage,
 * before crits and the streak itself) build a streak. Each hour of it adds
 * `step` to the next hour's damage, up to `max` (0.5 is +50%). An hour
 * short of `min`, or with no play at all, ends it. */
export interface CommunityKillstreak {
	/** The feed calls it out every this many hours. Default 5. */
	announceEvery?: number;
	max: number;
	min: number;
	/** "Killstreak" unless named. */
	name?: string;
	stat: CommunityStat | "damage";
	step: number;
}

/** Crit Hours: each week the seed sets `perWeek` windows of `hours` hours,
 * never touching each other, when every hit deals `multiplier` times. */
export interface CommunityCritHours {
	/** Listed in advance; otherwise each shows only once it starts. */
	announced?: boolean;
	hours: number;
	multiplier: number;
	/** "Crit Hours" unless named. */
	name?: string;
	perWeek: number;
}

/** ÜberCharge: each week the seed sets `perWeek` windows of `hours` hours
 * (never on a Crit Hour) when the community's hits do nothing. `goal`
 * counts of `stat` during a window (only from runs as `class`, if set) pop
 * it early. Orders, components and the escort's fall still hit. */
export interface CommunityUber {
	class?: string;
	goal: number;
	hours: number;
	/** What popping it takes, for the page: "Revive 30 teammates as Medic". */
	label: string;
	/** "ÜberCharge" unless named. */
	name?: string;
	perWeek: number;
	stat: CommunityStat;
}

/** Second Wind: once a fight, the first time health falls to `below` of max
 * (a killing hit included), it heals to `healTo`, unless the pinned order
 * `orderId` was filled before. */
export interface CommunitySecondWind {
	below: number;
	healTo: number;
	/** "Second Wind" unless named. */
	name?: string;
	orderId?: string;
}

/** Idle counterattack: a UTC day that deals less than `minDamage` ends with
 * Gray Mann repairing `heal` HP at midnight. A day the fight covers only in
 * part needs only its part of `minDamage`. Damage an ÜberCharge soaked
 * counts: the community was not idle. The fight's last day ends with the
 * fight, before any midnight, so it never ends in a counterattack. */
export interface CommunityCounterattack {
	heal: number;
	minDamage: number;
	/** "Gray Mann counterattacks" unless named. */
	name?: string;
}

/** A part the boss leaves exposed for one day: `goal` counts of `stat`
 * that day break it for `bonus` damage, past armour. Missing it costs
 * nothing. */
export interface CommunityComponent {
	bonus: number;
	goal: number;
	id: string;
	name: string;
	stat: CommunityStat;
}

export type CommunityRewardKind =
	| "banner"
	| "nameplate"
	| "title"
	| "trophy"
	| "xp";

/**
 * When a reward pays:
 * - always: when the fight ends, win or lose.
 * - defeat: the boss went down.
 * - early: it went down with at least `earlyHours` left.
 * - overkill: it went down with at least `overkill` damage past 0.
 * - close: it got away with at most `closeShare` of its health.
 */
export type CommunityRewardWhen =
	| "always"
	| "close"
	| "defeat"
	| "early"
	| "overkill";

export interface CommunityReward {
	closeShare?: number;
	description: string;
	earlyHours?: number;
	id: string;
	/** The Locker item it gives (a COSMETIC_CATALOG id with a rewardGrant
	 * rule), for a title, banner or nameplate. Without one the reward is kept
	 * on the merc's record only. */
	itemId?: string;
	kind: CommunityRewardKind;
	/** Least damage a merc must deal to earn it. Default 1. */
	minDamage?: number;
	name: string;
	overkill?: number;
	/** With who "top": the top this many by damage. */
	top?: number;
	when: CommunityRewardWhen;
	/** "everyone": every merc who dealt minDamage. "top": the top few. */
	who: "everyone" | "top";
	/** XP paid, for kind "xp" (and any other reward that pays some). */
	xp?: number;
}

export type CommunityMetal = "australium" | "bronze" | "gold" | "silver";

/** A merc's tier by their own damage, like TF2's campaign coins. Paid when
 * the fight ends, win or lose. */
export interface CommunityContributorTier {
	id: string;
	metal: CommunityMetal;
	minDamage: number;
	name: string;
	xp: number;
}

export type CommunityVoiceCue =
	| "component-broken"
	| "counterattack"
	| "crit-hours"
	| "defeated"
	| "escaped"
	| "escort"
	| "escort-down"
	| "killstreak"
	| "killstreak-ended"
	| "objective-done"
	| "objective-missed"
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

/** Every voice cue, for the admin form and its checks. */
export const COMMUNITY_VOICE_CUES: readonly CommunityVoiceCue[] = [
	"component-broken",
	"counterattack",
	"crit-hours",
	"defeated",
	"escaped",
	"escort",
	"escort-down",
	"killstreak",
	"killstreak-ended",
	"objective-done",
	"objective-missed",
	"plates-broken",
	"repair",
	"sabotage",
	"second-wind",
	"second-wind-stopped",
	"start",
	"uber",
	"uber-faded",
	"uber-popped",
	"vote",
];

export interface CommunityGoalDefinition {
	boss: CommunityBoss;
	cadence: CommunityGoalCadence;
	/** Each day the seed names one class; counts from runs where it was
	 * played deal `multiplier` times. */
	classWeakPoint?: { classes: readonly string[]; multiplier: number };
	/** Each day the seed names one class, never that day's weak class;
	 * counts from runs where it was played deal `multiplier` times (0.5). */
	classResistance?: { classes: readonly string[]; multiplier: number };
	/** Each day the seed leaves one of these exposed. */
	components?: { pool: readonly CommunityComponent[] };
	contributorTiers?: readonly CommunityContributorTier[];
	counterattack?: CommunityCounterattack;
	critHours?: CommunityCritHours;
	/** Off: the API and site skip it, as if it did not exist. */
	enabled: boolean;
	endsAt: string;
	id: string;
	killstreak?: CommunityKillstreak;
	maxHp: number;
	/** The event's name: "Smissmas 2026". */
	name: string;
	objectives: {
		/** Orders every week. */
		pinned: readonly CommunityObjectiveTemplate[];
		/** Orders drawn each week by the seed. */
		pool: readonly CommunityObjectiveTemplate[];
		/** How many to draw from the pool each week. */
		perWeek: number;
	};
	/** What a missed order is called in the feed: "Coal in every stocking". */
	penaltyName?: string;
	/** In order of `at`, highest first; the first at 1. */
	phases: readonly CommunityPhase[];
	/** Who repairs it, for the feed: "Workshop elves". */
	regenName: string;
	/** HP repaired an hour, before any multiplier. */
	regenPerHour: number;
	rewards: readonly CommunityReward[];
	/** Each week, with this chance (0 to 1), one bulletin from the pool. */
	sabotage?: { chance: number; pool: readonly CommunitySabotageTemplate[] };
	secondWind?: CommunitySecondWind;
	/** Changes every draw: orders, missions, sabotage, the vote, classes,
	 * Crit Hours, ÜberCharges and components. */
	seed: string;
	sources: readonly CommunityDamageSource[];
	startsAt: string;
	/** The holiday dress it was made for, the season theme's id. The site
	 * dresses the page from the site-wide theme switch. */
	theme?: SeasonalThemeId;
	uber?: CommunityUber;
	voice?: Partial<Record<CommunityVoiceCue, readonly CommunityVoiceLine[]>>;
	/** Each week two options from the pool; signed-in mercs vote for the
	 * first `hours` of the week. */
	vote?: { hours: number; pool: readonly CommunityVoteOption[] };
}
