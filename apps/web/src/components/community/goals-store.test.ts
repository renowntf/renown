import { beforeEach, describe, expect, test } from "bun:test";
import {
	type CommunityGoalDefinition,
	communityGoalsFor,
	computeCommunityGoal,
	DEFAULT_COMMUNITY_GOALS,
} from "@renown/game-data";

import {
	forgetGoals,
	goalChanged,
	goalsAnswered,
	goalsAskedAgain,
	goalVotes,
	readGoals,
	readNoGoals,
	subscribeGoals,
} from "./goals-store";
import type { CommunityGoalEntry } from "./use-community-goals";

// The goals stay as the API last answered for as long as the site is open,
// so a screen opened later has the boss from its first draw: the ConTracker
// lights up on the boss instead of on the daily orders and then redrawing.

/** Mid-December 2026: Saint Nickel and a weekly boss both run. */
const NOW = Date.parse("2026-12-09T12:00:00Z");

function entryOf(
	definition: CommunityGoalDefinition,
	contributors = 5
): CommunityGoalEntry {
	return {
		contributors,
		definition,
		me: null,
		state: computeCommunityGoal(definition, [], NOW),
		top: [],
	};
}

const { season, weekly } = communityGoalsFor(DEFAULT_COMMUNITY_GOALS, NOW);
const SEASON = entryOf(season);
const WEEKLY = entryOf(weekly);

beforeEach(forgetGoals);

describe("the kept community goals", () => {
	test("nothing is asked yet: loading, no goals, on the server too", () => {
		expect(readGoals()).toEqual({ goals: [], load: "loading" });
		expect(readNoGoals()).toEqual({ goals: [], load: "loading" });
	});

	test("an answer is live, and a screen opened later starts from it", () => {
		goalsAnswered([SEASON, WEEKLY]);
		// The lobby has gone; Contracts opens and reads before it has asked.
		expect(readGoals()).toEqual({ goals: [SEASON, WEEKLY], load: "live" });
		// The server still draws nothing, so the first draw matches its page.
		expect(readNoGoals()).toEqual({ goals: [], load: "loading" });
	});

	test("a first ask with nothing to show is offline", () => {
		goalsAnswered(null);
		expect(readGoals()).toEqual({ goals: [], load: "offline" });
	});

	test("nothing to show after an answer keeps that answer, still live", () => {
		goalsAnswered([SEASON]);
		goalsAnswered(null);
		expect(readGoals()).toEqual({
			failed: true,
			goals: [SEASON],
			load: "live",
		});
	});

	test("a failed ask is over with the next answer, or another try", () => {
		goalsAnswered([SEASON]);
		goalsAnswered(null);
		goalsAskedAgain();
		expect(readGoals()).toEqual({ goals: [SEASON], load: "live" });
		goalsAnswered(null);
		goalsAnswered([SEASON]);
		expect(readGoals()).toEqual({ goals: [SEASON], load: "live" });
	});

	test("an answer after offline brings the goals back", () => {
		goalsAnswered(null);
		goalsAnswered([SEASON]);
		expect(readGoals()).toEqual({ goals: [SEASON], load: "live" });
	});

	test("asked again by hand: waiting after offline, live numbers stay", () => {
		goalsAnswered(null);
		goalsAskedAgain();
		expect(readGoals()).toEqual({ goals: [], load: "loading" });
		goalsAnswered([SEASON]);
		goalsAskedAgain();
		expect(readGoals()).toEqual({ goals: [SEASON], load: "live" });
	});

	test("a newer answer replaces the older one", () => {
		goalsAnswered([SEASON, WEEKLY]);
		goalsAnswered([WEEKLY]);
		expect(readGoals().goals).toEqual([WEEKLY]);
	});

	test("a vote's answer replaces that goal only", () => {
		goalsAnswered([SEASON, WEEKLY]);
		const voted = entryOf(weekly, 6);
		goalChanged(weekly.id, voted);
		expect(readGoals()).toEqual({ goals: [SEASON, voted], load: "live" });
	});

	test("each answered vote counts, so an older list can be told", () => {
		goalsAnswered([WEEKLY]);
		const before = goalVotes();
		goalsAnswered([WEEKLY]);
		expect(goalVotes()).toBe(before);
		goalChanged(weekly.id, entryOf(weekly, 6));
		expect(goalVotes()).toBe(before + 1);
	});

	test("every screen listening hears each change, until it stops", () => {
		let lobby = 0;
		let contracts = 0;
		const stopLobby = subscribeGoals(() => {
			lobby += 1;
		});
		subscribeGoals(() => {
			contracts += 1;
		});
		goalsAnswered([SEASON]);
		stopLobby();
		goalsAnswered(null);
		goalChanged(season.id, entryOf(season, 9));
		expect(lobby).toBe(1);
		expect(contracts).toBe(3);
	});

	test("each change is a new answer, so a screen reading it draws again", () => {
		goalsAnswered([SEASON]);
		const before = readGoals();
		goalsAnswered([SEASON]);
		expect(readGoals()).not.toBe(before);
	});
});
