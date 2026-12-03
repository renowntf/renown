// Admin's boss fight overrides: the shapes. A patch edits one fight, an
// override turns a boss off or on with its patch, a custom boss is Admin's
// own, and a pin puts a boss on one week or season. How they apply is in
// tunables-bosses-patch.ts and tunables-bosses-roster.ts.

import type {
	CommunityBoss,
	CommunityComponent,
	CommunityContributorTier,
	CommunityCounterattack,
	CommunityCritHours,
	CommunityDamageSource,
	CommunityGoalCadence,
	CommunityGoalDefinition,
	CommunityKillstreak,
	CommunityObjectiveTemplate,
	CommunityPhase,
	CommunityReward,
	CommunitySabotageTemplate,
	CommunitySecondWind,
	CommunityUber,
	CommunityVoiceCue,
	CommunityVoiceLine,
	CommunityVoteOption,
} from "./community-goals";
import type { RotationKit } from "./community-goals-rotation-config";

/** The optional mechanics a patch can set, replace or (with null) remove. */
export const BOSS_MECHANICS = [
	"classResistance",
	"classWeakPoint",
	"components",
	"counterattack",
	"critHours",
	"killstreak",
	"sabotage",
	"secondWind",
	"uber",
	"vote",
] as const;

export type BossMechanic = (typeof BOSS_MECHANICS)[number];

/**
 * Edits to one fight. Whole lists (phases, rewards...) replace the built
 * ones; the `...Edits` maps change one entry by its id (or a phase by its
 * number from 1) and leave the rest.
 */
export interface BossPatch {
	/** The card: name, title, epithet, flavour, badges. */
	boss?: Partial<
		Pick<CommunityBoss, "badges" | "epithet" | "flavour" | "name" | "title">
	>;
	classResistance?: CommunityGoalDefinition["classResistance"] | null;
	classWeakPoint?: CommunityGoalDefinition["classWeakPoint"] | null;
	components?: { pool: readonly CommunityComponent[] } | null;
	contributorTiers?: readonly CommunityContributorTier[];
	counterattack?: CommunityCounterattack | null;
	critHours?: CommunityCritHours | null;
	/** Health times this, before maxHp. */
	hpMultiplier?: number;
	killstreak?: CommunityKillstreak | null;
	maxHp?: number;
	/** The event's name: "Week of 8 December 2026". */
	name?: string;
	objectives?: {
		perWeek?: number;
		pinned?: readonly CommunityObjectiveTemplate[];
		pool?: readonly CommunityObjectiveTemplate[];
	};
	/** An order (pinned, drawn or a bulletin) by id: its goal, deadline,
	 * damage, heal penalty (healOnMiss) or title. */
	orderEdits?: Readonly<Record<string, Partial<CommunitySabotageTemplate>>>;
	penaltyName?: string;
	/** A phase by its number from 1: armour, repairs, penalty multiplier,
	 * lines, weak points... */
	phaseEdits?: Readonly<Record<string, Partial<CommunityPhase>>>;
	phases?: readonly CommunityPhase[];
	regenName?: string;
	regenPerHour?: number;
	/** A reward by id: its XP, name, who and when. */
	rewardEdits?: Readonly<Record<string, Partial<CommunityReward>>>;
	rewards?: readonly CommunityReward[];
	sabotage?: CommunityGoalDefinition["sabotage"] | null;
	secondWind?: CommunitySecondWind | null;
	/** A damage source's weight by id. */
	sourceWeights?: Readonly<Record<string, number>>;
	sources?: readonly CommunityDamageSource[];
	uber?: CommunityUber | null;
	/** Lines per cue, in place of the built ones for that cue. */
	voice?: Partial<Record<CommunityVoiceCue, readonly CommunityVoiceLine[]>>;
	vote?: { hours: number; pool: readonly CommunityVoteOption[] } | null;
}

export interface BossOverride {
	/** False takes it out; true puts a listed goal that is off back in. */
	enabled?: boolean;
	patch?: BossPatch;
}

/** A boss of Admin's own, built by the rotation's rules. */
export interface CustomBoss {
	badges?: readonly string[];
	cadence: CommunityGoalCadence;
	enabled?: boolean;
	epithet: string;
	flavour: string;
	id: string;
	/** Its wild mechanics, by name (see RotationKit). */
	kit: RotationKit;
	name: string;
	patch?: BossPatch;
	/** Said when its second phase starts. */
	phaseLine: string;
	phaseName: string;
	/** The roster robot (MVM_ROBOTS id) whose model and icon it uses. */
	robotId: string;
	title: string;
	/** The damage source it is weak to in its second phase, and how weak. */
	weak: string;
	weakMultiplier: number;
}

/** A boss for one week (`at`: the week's Tuesday, YYYY-MM-DD) or one
 * season (`at`: its number, "5"). */
export interface BossPin {
	at: string;
	bossId: string;
	cadence: CommunityGoalCadence;
}

export interface BossOverrides {
	bosses?: Readonly<Record<string, BossOverride>>;
	custom?: readonly CustomBoss[];
	order?: { season?: readonly string[]; weekly?: readonly string[] };
	pins?: readonly BossPin[];
}
