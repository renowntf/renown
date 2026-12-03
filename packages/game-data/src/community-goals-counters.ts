// Community goals: time units, the community counters and classes, and the
// tally counter key. Part of community-goals.ts, which re-exports it.

export const COMMUNITY_HOUR_MS = 3_600_000;
export const COMMUNITY_DAY_MS = 24 * COMMUNITY_HOUR_MS;
export const COMMUNITY_WEEK_MS = 7 * COMMUNITY_DAY_MS;

/** The counters the API adds up for the whole community. The match stats
 * are the plugin's own (StatKey); the last two come from the site and the
 * contract service. */
export const COMMUNITY_STATS = [
	"missionsCompleted",
	"wavesCleared",
	"robotsKilled",
	"giantsKilled",
	"tanksDestroyed",
	"sentryBustersDestroyed",
	"bombResets",
	"revives",
	"creditsCollected",
	"headshots",
	"backstabs",
	"bossDamage",
	"buildingsDestroyed",
	"contractsCompleted",
	"dutyPunches",
] as const;

export type CommunityStat = (typeof COMMUNITY_STATS)[number];

/** The classes a class weak point can name, as the plugin names them. */
export const COMMUNITY_CLASSES = [
	"scout",
	"soldier",
	"pyro",
	"demoman",
	"heavy",
	"engineer",
	"medic",
	"sniper",
	"spy",
] as const;

export type CommunityGoalCadence = "season" | "weekly";

/**
 * A tally's counter key:
 * - `stat`: the whole community.
 * - `stat@scope`: one mission (its id) or one playlist (`expeditions`).
 * - `...~class`: only the part from runs where the merc played that class.
 *
 * A Doe's Doom clear by a Demoman adds 1 to `missionsCompleted`,
 * `missionsCompleted@mvm_decoy_intermediate`, `missionsCompleted~demoman`
 * and `missionsCompleted@mvm_decoy_intermediate~demoman`.
 */
export function communityCounterKey(
	stat: CommunityStat,
	scope?: string,
	playedClass?: string
): string {
	return `${stat}${scope ? `@${scope}` : ""}${playedClass ? `~${playedClass}` : ""}`;
}
