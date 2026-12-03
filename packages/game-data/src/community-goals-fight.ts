// Community goals: computeCommunityGoal, the fight replayed from the
// tallies. Part of community-goals.ts, which re-exports it. The fight's
// record and shared steps are in community-goals-fight-state.ts, its
// timeline in -fight-moments.ts, a tally in -fight-tally.ts, the killstreak
// in -fight-streak.ts and the answer in -fight-answer.ts.

import { COMMUNITY_HOUR_MS } from "./community-goals-counters";
import type { CommunityGoalDefinition } from "./community-goals-definition";
import { fightAnswer } from "./community-goals-fight-answer";
import { fightMoments, playMoment } from "./community-goals-fight-moments";
import {
	armPhase,
	flushRepair,
	note,
	repairTo,
	startFight,
} from "./community-goals-fight-state";
import { closeStreak } from "./community-goals-fight-streak";
import { playTally } from "./community-goals-fight-tally";
import {
	type CommunityTally,
	type CommunityVotes,
	iso,
} from "./community-goals-plan";
import type { CommunityGoalState } from "./community-goals-state";

/**
 * The fight as it stands at `now`: health, phase, orders and the event log,
 * from the community's tallies and the weekly votes. Pure: the same input
 * gives the same answer.
 *
 * Order of play at one moment: repairs up to it, then that tally's damage,
 * then the component it breaks, then orders it fills, then deadlines that
 * fall on it, then midnight (repairs in the log, a counterattack), then
 * bulletins, the vote, Crit Hours and ÜberCharges that start or end on it.
 * A tally counts in the hour, day and week it closes (a tally at midnight
 * belongs to the day before). A phase takes hold from the next tally.
 * Phases never go back: repairs and penalties can heal the boss past a
 * mark, but broken armour stays broken. Repairs show in the log once a day
 * (midnight UTC) and at `now`.
 *
 * A tally's damage (see communityDamage for its order of operations): an
 * ÜberCharge up for it soaks all of it, unless the tally's own counts pop
 * it; else the escort takes its share, the plates theirs, and the boss the
 * rest. After every hit that lands: Second Wind (once, when health falls
 * to its mark, a killing hit included), then defeat, then phases.
 * Health never goes under 0 or over max.
 */
export function computeCommunityGoal(
	goal: CommunityGoalDefinition,
	tallies: readonly CommunityTally[],
	now: Date | number | string,
	options: { eventLimit?: number; votes?: CommunityVotes } = {}
): CommunityGoalState {
	const f = startFight(goal, now, options);
	const { at, end, max, start } = f;
	if (at < start) {
		return fightAnswer(f, "upcoming");
	}
	f.events.push({ amount: 0, at: iso(start), hp: max, kind: "start" });
	// The first phase starts with the fight: its plates go up and its escort
	// rolls in at once (later phases arm theirs when health falls to them).
	if (armPhase(f, 0)) {
		f.events.push({
			amount: 0,
			at: iso(start),
			hp: max,
			kind: "escort",
			phase: 0,
		});
	}

	const stop = Math.min(at, end);
	for (const moment of fightMoments(f, tallies, stop)) {
		if (f.defeatedAt !== null) {
			break;
		}
		// A tally belongs to the hour before it: close only the hours before.
		closeStreak(
			f,
			moment.kind === 0
				? Math.floor((moment.t - 1) / COMMUNITY_HOUR_MS) * COMMUNITY_HOUR_MS
				: moment.t
		);
		repairTo(f, moment.t);
		if (moment.kind === 0) {
			playTally(f, moment.t, moment.tally);
		} else {
			playMoment(f, moment);
		}
	}

	if (f.defeatedAt !== null) {
		return fightAnswer(f, "defeated");
	}
	closeStreak(f, stop);
	repairTo(f, stop);
	flushRepair(f, stop);
	if (at >= end) {
		note(f, end, { kind: "escaped" });
		return fightAnswer(f, "escaped");
	}
	return fightAnswer(f, "active");
}
