// Community goals: health between answers, contribution and rewards.
// Part of community-goals.ts, which re-exports it.

import {
	COMMUNITY_HOUR_MS,
	COMMUNITY_WEEK_MS,
} from "./community-goals-counters";
import { communityDamage, phaseOf } from "./community-goals-damage";
import type {
	CommunityContributorTier,
	CommunityGoalDefinition,
	CommunityReward,
	CommunityRewardWhen,
} from "./community-goals-definition";
import {
	type CommunityTally,
	type CommunityVotes,
	communityDayAt,
	communityVoteWinner,
	communityWeekAt,
	formatCommunityNumber,
	ms,
	planCommunityGoal,
} from "./community-goals-plan";
import {
	type CommunityGoalState,
	inWindow,
	spans,
} from "./community-goals-state";

/** Health between two answers from the API: repairs keep ticking. */
export function communityHpAt(
	goal: CommunityGoalDefinition,
	state: CommunityGoalState,
	now: Date | number | string
): number {
	if (state.status !== "active") {
		return state.hp;
	}
	const to = Math.min(ms(now), Date.parse(goal.endsAt));
	const hours = Math.max(0, to - Date.parse(state.asOf)) / COMMUNITY_HOUR_MS;
	return Math.min(
		state.maxHp,
		Math.round(state.hp + state.regenPerHour * hours)
	);
}

/** The phase in effect for a tally at `at` (it takes hold after the hit
 * that broke it). */
export function communityPhaseAt(
	state: Pick<CommunityGoalState, "phaseHistory">,
	at: Date | number | string
): number {
	const t = ms(at);
	let phase = 0;
	for (const entry of state.phaseHistory) {
		if (Date.parse(entry.at) < t) {
			phase = entry.phase;
		}
	}
	return phase;
}

/**
 * One merc's damage, from their own tallies, with the armour, plates, weak
 * points and vote of the moment each tally fell in. Orders count for the
 * community, not the merc, so they add nothing here.
 */
export function communityContribution(
	goal: CommunityGoalDefinition,
	state: CommunityGoalState,
	tallies: readonly CommunityTally[],
	votes?: CommunityVotes
): {
	bySource: Record<string, { count: number; damage: number }>;
	damage: number;
} {
	const plan = planCommunityGoal(goal);
	const start = Date.parse(goal.startsAt);
	const end = Date.parse(goal.endsAt);
	let stop = Math.min(end, Date.parse(state.asOf));
	if (state.defeatedAt) {
		stop = Math.min(stop, Date.parse(state.defeatedAt));
	}
	const voteOptions = new Map(
		(goal.vote?.pool ?? []).map((option) => [option.id, option])
	);
	const critSpans = spans(plan.critWindows);
	// ÜberCharges as the fight had them: up until popped (the popping tally
	// lands).
	const shields = (state.uber?.windows ?? []).map((window) => ({
		end: Date.parse(window.endsAt),
		popped: window.poppedAt
			? Date.parse(window.poppedAt)
			: Number.POSITIVE_INFINITY,
		start: Date.parse(window.startsAt),
	}));
	const streaks = (state.killstreak?.history ?? []).map((entry) => ({
		at: Date.parse(entry.at),
		bonus: entry.bonus,
	}));
	/** The streak bonus for a tally of the hour starting at `hourStart`. */
	const streakAt = (hourStart: number) => {
		let low = 0;
		let high = streaks.length - 1;
		let bonus = 0;
		while (low <= high) {
			const mid = (low + high) >> 1;
			const entry = streaks[mid];
			if (entry && entry.at <= hourStart) {
				bonus = entry.bonus;
				low = mid + 1;
			} else {
				high = mid - 1;
			}
		}
		return bonus;
	};
	const bySource: Record<string, { count: number; damage: number }> = {};
	let damage = 0;
	for (const tally of tallies) {
		const t = Date.parse(tally.at);
		if (!(t > start && t <= stop)) {
			continue;
		}
		if (
			shields.some(
				(window) =>
					window.start <= t - 1 && t - 1 < window.end && t < window.popped
			)
		) {
			continue;
		}
		const phase = communityPhaseAt(state, t);
		const broken = state.platesBroken[String(phase)];
		const week = communityWeekAt(goal, t - 1);
		const winner = communityVoteWinner(
			plan.ballots[week] ?? [],
			votes?.[String(week)]
		);
		const closes =
			start +
			week * COMMUNITY_WEEK_MS +
			(goal.vote?.hours ?? 0) * COMMUNITY_HOUR_MS;
		const result = communityDamage(
			goal,
			tally.counts,
			{
				crit: inWindow(critSpans, t - 1)
					? (goal.critHours?.multiplier ?? 1)
					: 1,
				day: communityDayAt(goal, t - 1),
				hoursLeft: (end - t) / COMMUNITY_HOUR_MS,
				phase,
				platesUp:
					Boolean(phaseOf(goal, phase).plates) &&
					(broken === undefined || t <= Date.parse(broken)),
				streak: goal.killstreak
					? streakAt(
							Math.floor((t - 1) / COMMUNITY_HOUR_MS) * COMMUNITY_HOUR_MS
						)
					: 0,
				voteDamage:
					winner && t - 1 >= closes
						? (voteOptions.get(winner)?.damageMultiplier ?? 1)
						: 1,
				week,
			},
			plan
		);
		damage += result.total;
		for (const hit of result.hits) {
			const entry = bySource[hit.sourceId] ?? { count: 0, damage: 0 };
			entry.count += hit.count;
			entry.damage += hit.damage;
			bySource[hit.sourceId] = entry;
		}
	}
	return { bySource, damage };
}

// ---------- Rewards ----------

export type CommunityRewardStatus = "earned" | "locked" | "missed" | "pending";

export interface CommunityRewardState {
	/** What is left to do, or why not. */
	note: string;
	reward: CommunityReward;
	status: CommunityRewardStatus;
}

type RewardFight = Pick<CommunityGoalState, "status"> &
	Partial<
		Pick<
			CommunityGoalState,
			"asOf" | "defeatedAt" | "hp" | "maxHp" | "overkill"
		>
	>;

/** Did the fight meet the reward's result: true, false, or not yet known. */
function resultMet(
	goal: CommunityGoalDefinition,
	reward: CommunityReward,
	fight: RewardFight
): boolean | null {
	const end = Date.parse(goal.endsAt);
	const won = fight.status === "defeated";
	const lost = fight.status === "escaped";
	switch (reward.when) {
		case "always":
			return won || lost ? true : null;
		case "defeat":
			return won ? true : lost ? false : null;
		case "early": {
			const need = (reward.earlyHours ?? 0) * COMMUNITY_HOUR_MS;
			if (won) {
				const downAt = fight.defeatedAt ? Date.parse(fight.defeatedAt) : end;
				return end - downAt >= need;
			}
			if (lost) {
				return false;
			}
			const now = fight.asOf
				? Date.parse(fight.asOf)
				: Number.NEGATIVE_INFINITY;
			return end - now < need ? false : null;
		}
		case "overkill":
			return won
				? (fight.overkill ?? 0) >= (reward.overkill ?? 0)
				: lost
					? false
					: null;
		case "close":
			if (lost) {
				return (
					(fight.hp ?? 0) <=
					(reward.closeShare ?? 0) * (fight.maxHp ?? goal.maxHp)
				);
			}
			return won ? false : null;
		default:
			return null;
	}
}

const WHEN_NOTES: Record<
	CommunityRewardWhen,
	(reward: CommunityReward) => string
> = {
	always: () => "",
	close: (reward) =>
		` if it gets away under ${Math.round((reward.closeShare ?? 0) * 100)}% health`,
	defeat: () => " and win",
	early: (reward) =>
		` and win with ${Math.round((reward.earlyHours ?? 0) / 24)} days to spare`,
	overkill: (reward) =>
		` and finish it with ${formatCommunityNumber(reward.overkill ?? 0)} overkill`,
};

/**
 * Where each reward stands for one merc. `me` is null for a visitor. A
 * reward is "pending" while the fight runs and the merc qualifies so far,
 * "locked" while they do not, "earned" once it is theirs, "missed" once it
 * cannot be.
 */
export function communityRewards(
	goal: CommunityGoalDefinition,
	fight: RewardFight,
	me: { damage: number; rank: number | null } | null
): CommunityRewardState[] {
	const over = fight.status === "defeated" || fight.status === "escaped";
	return goal.rewards.map((reward) => {
		const need = Math.max(1, reward.minDamage ?? 1);
		const qualifies =
			me !== null &&
			me.damage >= need &&
			(reward.who === "everyone" ||
				(me.rank !== null && me.rank <= (reward.top ?? 0)));
		const met = resultMet(goal, reward, fight);
		let note =
			reward.who === "top"
				? `Top ${reward.top ?? 0} by damage`
				: need <= 1
					? "Deal any damage"
					: `Deal ${formatCommunityNumber(need)} damage`;
		note += WHEN_NOTES[reward.when](reward);
		if (met === false || (over && !qualifies)) {
			return {
				note:
					met === false && fight.status === "escaped" && reward.when !== "close"
						? `${goal.boss.name} got away`
						: note,
				reward,
				status: "missed",
			};
		}
		if (qualifies) {
			return met
				? { note: "Yours", reward, status: "earned" }
				: {
						note: "Yours if the fight goes that way",
						reward,
						status: "pending",
					};
		}
		return { note, reward, status: "locked" };
	});
}

/** A merc's contributor tier and the next one up. */
export function communityContributorTier(
	goal: CommunityGoalDefinition,
	damage: number
): {
	next: CommunityContributorTier | null;
	tier: CommunityContributorTier | null;
	toNext: number;
} {
	const tiers = [...(goal.contributorTiers ?? [])].sort(
		(a, b) => a.minDamage - b.minDamage
	);
	let tier: CommunityContributorTier | null = null;
	let next: CommunityContributorTier | null = null;
	for (const entry of tiers) {
		if (damage >= entry.minDamage) {
			tier = entry;
		} else {
			next = entry;
			break;
		}
	}
	return {
		next,
		tier,
		toNext: next ? Math.max(0, next.minDamage - damage) : 0,
	};
}
