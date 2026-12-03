// Community goals: one giant robot the whole community fights together, on
// the website. Nobody meets it in a match. Every robot, wave and mission
// cleared on any Renown server (and every punch on the daily duty card)
// counts as damage against its health bar. It repairs itself by the hour,
// changes phase as it breaks, and orders with deadlines heal it when the
// community misses them. A season boss runs for the whole season; a weekly
// boss runs Tuesday to Tuesday next to it.
//
// On top of the damage, every part below is optional and set per goal:
// - Phases: armour, faster repairs, weak points, armour plates that only
//   some stats break, and a Last Stand hit near the end.
// - A class weak point that changes every day.
// - Orders with deadlines, drawn each week by the seed.
// - Sabotage: a Mann Co. bulletin mid-week that speeds up repairs until the
//   community fills its order.
// - A weekly vote between two modifiers.
// - Rewards by result (early win, overkill, a close loss) and by how much a
//   merc dealt (Bronze to Australium).
// - Voice lines from the Administrator and Gray Mann in the feed.
// - Killstreak: hours in a row of steady play make every hit land harder.
// - Crit Hours: a few seeded windows a week when every hit lands double.
// - ÜberCharge: seeded windows when the boss takes no hits, unless the
//   community pops it early (revives by Medics, say).
// - A healer escort a phase calls in, with its own health bar.
// - Second Wind: once a fight, near the end, it heals back up unless the
//   community pulled the plug first.
// - Idle counterattack: a quiet day and Gray Mann repairs it at midnight.
// - An exposed component each day, worth a big hit if broken that day.
// - A resistant class each day, the class weak point's opposite.
//
// Everything is data: a CommunityGoalDefinition is what Admin edits. The API
// keeps community tallies (counts per hour) and runs computeCommunityGoal over
// them; the site shows the answer. Same code on both, so the numbers agree.
// The Smissmas 2026 bosses are in community-goals-smissmas.ts.
//
// Time never comes from the clock here: every function takes `now`.

// The code is in community-goals-*.ts next to this file: counters,
// definition, plan (tallies, draws, the plan of a goal), damage, state (the
// fight's answer types and helpers), fight (computeCommunityGoal), results
// (health, contribution, rewards), feed and admin. This file re-exports them.

export { validateCommunityGoal } from "./community-goals-admin";
export {
	COMMUNITY_CLASSES,
	COMMUNITY_DAY_MS,
	COMMUNITY_HOUR_MS,
	COMMUNITY_STATS,
	COMMUNITY_WEEK_MS,
	type CommunityGoalCadence,
	type CommunityStat,
	communityCounterKey,
} from "./community-goals-counters";
export {
	type CommunityDamageContext,
	type CommunityDamageResult,
	type CommunityHit,
	communityCritAt,
	communityDamage,
} from "./community-goals-damage";
export {
	COMMUNITY_VOICE_CUES,
	type CommunityBoss,
	type CommunityComponent,
	type CommunityContributorTier,
	type CommunityCounterattack,
	type CommunityCritHours,
	type CommunityDamageSource,
	type CommunityEscort,
	type CommunityGoalDefinition,
	type CommunityKillstreak,
	type CommunityLastStand,
	type CommunityMetal,
	type CommunityObjectiveTemplate,
	type CommunityPhase,
	type CommunityPlates,
	type CommunityReward,
	type CommunityRewardKind,
	type CommunityRewardWhen,
	type CommunitySabotageTemplate,
	type CommunitySecondWind,
	type CommunityUber,
	type CommunityVoiceCue,
	type CommunityVoiceLine,
	type CommunityVoteOption,
} from "./community-goals-definition";
export {
	communityGoalsAt,
	communityVoiceLine,
	describeCommunityEvent,
} from "./community-goals-feed";
export { computeCommunityGoal } from "./community-goals-fight";
export {
	type CommunityGoalPlan,
	type CommunityObjective,
	type CommunityTally,
	type CommunityVotes,
	type CommunityWindow,
	communityDayAt,
	communityGoalWeeks,
	communityMissionName,
	communityRotation,
	communityVoteWinner,
	communityWeekAt,
	formatCommunityNumber,
	planCommunityGoal,
} from "./community-goals-plan";
export {
	type CommunityRewardState,
	type CommunityRewardStatus,
	communityContribution,
	communityContributorTier,
	communityHpAt,
	communityPhaseAt,
	communityRewards,
} from "./community-goals-results";
export {
	type CommunityBallot,
	type CommunityComponentState,
	type CommunityCounterattackState,
	type CommunityCritHoursState,
	type CommunityEscortState,
	type CommunityEventKind,
	type CommunityGoalEvent,
	type CommunityGoalState,
	type CommunityGoalStatus,
	type CommunityKillstreakState,
	type CommunityObjectiveState,
	type CommunityObjectiveStatus,
	type CommunitySecondWindState,
	type CommunityUberState,
	communityStreakBonus,
} from "./community-goals-state";
