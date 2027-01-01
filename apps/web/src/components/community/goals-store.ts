// The community goals as the API last answered, kept for as long as the site
// is open and shared by every screen that shows them (the lobby's Today list
// and strip, the boss on the ConTracker). A screen opened later starts from
// this answer while it asks again. Without it the ConTracker lit up on the
// daily orders and redrew a moment later, when the answer came: a new node on
// the map, another page on the glass and another sheet under it. No markup,
// no requests (goals-store.test.ts).

import { loadAfter } from "./ask-community-goals";
import type { CommunityGoalEntry, CommunityLoad } from "./use-community-goals";

export interface GoalsAnswer {
	/** The last ask failed and the goals from before stand in. A page's first
	 * goals come from the server and carry no merc, so the merc's own part is
	 * then missing. */
	failed?: boolean;
	goals: CommunityGoalEntry[];
	load: CommunityLoad;
}

/** Nothing asked yet: what the server draws, and the site until an ask ends. */
const NONE: GoalsAnswer = { goals: [], load: "loading" };

let kept: GoalsAnswer = NONE;
let votes = 0;
const listeners = new Set<() => void>();

function keep(next: GoalsAnswer) {
	kept = next;
	for (const listener of listeners) {
		listener();
	}
}

export const readGoals = (): GoalsAnswer => kept;
export const readNoGoals = (): GoalsAnswer => NONE;

/** Tells `listener` of every change; returns the way to stop. */
export function subscribeGoals(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** An ask ended: its goals, or null for nothing to show. With nothing to
 * show the goals from before stay, and stay live if they were. */
export function goalsAnswered(parsed: CommunityGoalEntry[] | null) {
	const stale = parsed === null && kept.goals.length > 0;
	keep({
		goals: parsed ?? kept.goals,
		load: loadAfter(kept.load, parsed !== null),
		...(stale ? { failed: true } : {}),
	});
}

/** Another ask by hand after one failed: back to waiting for it. */
export function goalsAskedAgain() {
	const { failed, goals, load } = kept;
	if (failed || load === "offline") {
		keep({ goals, load: load === "offline" ? "loading" : load });
	}
}

/** How many votes were answered: a list asked for before one is older. */
export const goalVotes = (): number => votes;

/** One goal as the API answered a vote on it. */
export function goalChanged(goalId: string, next: CommunityGoalEntry) {
	votes += 1;
	keep({
		...kept,
		goals: kept.goals.map((entry) =>
			entry.definition.id === goalId ? next : entry
		),
	});
}

/** Back to nothing asked and nobody listening: for a test. */
export function forgetGoals() {
	listeners.clear();
	kept = NONE;
}
