// Community goals rotation: its tuning and the shapes Admin's boss layer
// (tunables-bosses.ts) and the roster are written in. See
// community-goals-rotation.ts for how a rotation boss is built.

import type {
	CommunityGoalCadence,
	CommunityStat,
} from "./community-goals-counters";
import type {
	CommunityBoss,
	CommunityGoalDefinition,
	CommunityVoiceCue,
	CommunityVoiceLine,
} from "./community-goals-definition";

// ---------- Tuning ----------

/** Mission clears a week the weekly boss is sized for. A clear by each merc
 * of a squad counts once for that merc. */
export const ROTATION_WEEKLY_CLEARS = 100;

/** Mission clears the season boss is sized for over 30 days. */
export const ROTATION_SEASON_CLEARS = 400;

/** About the damage one merc's mission clear deals with everything that
 * comes with it (waves, robots, giants, Tanks, credits). */
export const ROTATION_DAMAGE_PER_CLEAR = 1800;

/** Share of its health a boss repairs over a whole fight, at base rate. */
export const ROTATION_REPAIR_SHARE = 0.08;

/** Stock missions featured each week. */
export const ROTATION_WEEKLY_FEATURED = 3;

/** Stock missions featured each week of a season boss. */
export const ROTATION_SEASON_FEATURED = 2;

/** One season's dates, as the season schedule has them. */
export interface CommunitySeasonWindow {
	/** When it ends, the start of the next one. */
	endsAt: string;
	/** The goal's name: the season config's label, or the month ("January
	 * 2027") for a calendar month window. Never built from `number`. */
	label: string;
	number: number;
	startsAt: string;
}

export interface CommunityRotationOptions {
	/** Admin's boss layer (tunables-bosses.ts). Default: the built-in roster. */
	bosses?: CommunityRotationBosses;
	/** Mission ids that may be featured. Default: every stock mission. */
	missionIds?: Iterable<string>;
	/** The season in force at a moment. Default: calendar months, numbered
	 * from 0 in August 2026 (communitySeasonWindowAt). */
	season?: (at: number) => CommunitySeasonWindow | null;
}

/** What a rotation boss is sized for (the ROTATION_ constants above). */
export interface RotationSizing {
	damagePerClear: number;
	repairShare: number;
	seasonClears: number;
	weeklyClears: number;
}

/**
 * Admin's edits to the rotation, kept as overrides by boss id so a code
 * update to a boss never wipes them (tunables-bosses.ts builds this).
 * - pick: the boss of a week (round: the week's index, startsAt: its
 *   Tuesday) or of a season (round: its number). Undefined keeps the
 *   built-in pick.
 * - edit: changes a built goal, after every rule here.
 * - sizing: in place of the ROTATION_ constants.
 */
export interface CommunityRotationBosses {
	edit?: (
		goal: CommunityGoalDefinition,
		boss: RotationBoss
	) => CommunityGoalDefinition;
	pick?: (
		cadence: CommunityGoalCadence,
		round: number,
		startsAt: string
	) => RotationBoss | undefined;
	sizing?: Partial<RotationSizing>;
}

/**
 * A boss's wild mechanics, by name only: kitParts sizes every number from
 * the boss's health and pace. Each part is optional.
 * - components: parts it leaves exposed, one a day.
 * - counterattack, secondWind: the names in the feed.
 * - escort: a healer escort its phase `phase` calls in (sources from the
 *   rotation's damage sources).
 * - resist: the classes it can resist, one a day.
 * - uber: what pops its ÜberCharge, with {goal} in the label.
 * - voice: its own lines for the new cues, in place of the stock ones.
 */
export interface RotationKit {
	components?: readonly { id: string; name: string; stat: CommunityStat }[];
	counterattack?: string;
	critHours?: { announced: boolean; name: string };
	escort?: { name: string; phase: number; sources: readonly string[] };
	killstreak?: { name: string; stat: CommunityStat | "damage" };
	resist?: readonly string[];
	secondWind?: string;
	uber?: { class?: string; label: string; name: string; stat: CommunityStat };
	voice?: Partial<Record<CommunityVoiceCue, readonly CommunityVoiceLine[]>>;
}

export interface RotationBoss extends CommunityBoss {
	/** Admin's id for a boss of its own; a built-in boss goes by robotId. */
	id?: string;
	kit: RotationKit;
	/** Said when its second phase starts. */
	phaseLine: string;
	phaseName: string;
	/** The damage source it is weak to in that phase, and how weak. */
	weak: string;
	weakMultiplier: number;
}
