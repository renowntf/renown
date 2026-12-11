// Which community goal the small goal card shows (community-goal-card.tsx),
// and the few facts it prints. Only a goal from the API's own answer that is
// running right now: while the API is still asked, when it failed, or when no
// goal runs, there is no card at all. No markup, no requests.

import type { CommunityGoalDefinition } from "@renown/game-data";

import { formatCountdown, liveHp } from "./community-words";
import type { CommunityGoalEntry, CommunityLoad } from "./use-community-goals";

/** What useCommunityGoals hands back, as far as the card needs it. */
export interface GoalFeed {
	goals: readonly CommunityGoalEntry[];
	load: CommunityLoad;
}

/** True while the fight is on: the API says active and `now` is inside its
 * window. */
export function isGoalRunning(entry: CommunityGoalEntry, now: number): boolean {
	const start = Date.parse(entry.definition.startsAt);
	const end = Date.parse(entry.definition.endsAt);
	return (
		entry.state.status === "active" &&
		Number.isFinite(start) &&
		Number.isFinite(end) &&
		start <= now &&
		now < end
	);
}

/** The goal the card shows: the running season boss first (the one the
 * community page opens on), else the first running goal. Null hides the
 * card: no live answer yet, a failed ask, or nothing running. */
export function headlineGoal(
	feed: GoalFeed,
	now: number
): CommunityGoalEntry | null {
	if (feed.load !== "live") {
		return null;
	}
	const running = feed.goals.filter((entry) => isGoalRunning(entry, now));
	return (
		running.find((entry) => entry.definition.cadence === "season") ??
		running[0] ??
		null
	);
}

export interface GoalCardReward {
	/** What it is: "trophy", "title", "banner", "xp"... */
	kind: string;
	/** How many more rewards the goal hands out. */
	more: number;
	/** What those others are, each kind once, in the goal's order. */
	moreKinds: readonly string[];
	name: string;
}

/** The reward the card names: what everyone gets when the boss goes down,
 * an item before plain XP, and how many more the goal hands out. */
export function headlineReward(
	definition: CommunityGoalDefinition
): GoalCardReward | null {
	const { rewards } = definition;
	const forAll = rewards.filter(
		(reward) => reward.when === "defeat" && reward.who === "everyone"
	);
	const pick =
		forAll.find((reward) => reward.kind !== "xp") ?? forAll[0] ?? rewards[0];
	if (!pick) {
		return null;
	}
	const moreKinds = new Set(
		rewards.filter((reward) => reward !== pick).map((reward) => reward.kind)
	);
	return {
		kind: pick.kind,
		more: rewards.length - 1,
		moreKinds: [...moreKinds],
		name: pick.name,
	};
}

export interface GoalCardFacts {
	/** How many mercs have hit the boss. */
	contributors: number;
	/** The boss's health now, 0 to 1. */
	health: number;
	/** The boss's health now, in HP (with the repairs since the answer). */
	hp: number;
	/** The signed-in merc's own damage and rank; null for a guest. */
	mine: { damage: number; rank: number | null } | null;
	reward: GoalCardReward | null;
	/** "26d 3h left". */
	timeLeft: string;
}

export function goalCardFacts(
	entry: CommunityGoalEntry,
	now: number
): GoalCardFacts {
	const hp = liveHp(entry, now);
	return {
		contributors: entry.contributors,
		health: Math.max(0, Math.min(1, hp / entry.state.maxHp)),
		hp,
		mine: entry.me ? { damage: entry.me.damage, rank: entry.me.rank } : null,
		reward: headlineReward(entry.definition),
		timeLeft: `${formatCountdown(Date.parse(entry.definition.endsAt) - now)} left`,
	};
}
