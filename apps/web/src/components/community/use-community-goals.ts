"use client";

// Community goals (game-data community-goals.ts) from the API:
//   GET  /api/renown/community-goals              every running goal: its
//        definition, the fight as it stands, the top mercs, and the signed-in
//        merc's own damage and vote
//   POST /api/renown/community-goals/:id/vote     { optionId } for this week
// The API runs computeCommunityGoal; the site only shows the answer, and
// ticks the repairs between answers (communityHpAt). A malformed goal never
// reaches the screen. With no API answer no boss shows, only a line saying
// the numbers did not come in; an ask that hangs counts as no answer once its
// time is up (ask-community-goals.ts).

import { env } from "@renown/env/web";
import {
	useCallback,
	useContext,
	useEffect,
	useState,
	useSyncExternalStore,
} from "react";

import { pollCommunityGoals } from "./ask-community-goals";
import { GoalsSeed } from "./goals-seed";
import {
	goalChanged,
	goalsAnswered,
	goalsAskedAgain,
	goalVotes,
	readGoals,
	readNoGoals,
	subscribeGoals,
} from "./goals-store";
import {
	type CommunityGoalEntry,
	type CommunityLoad,
	GOALS_PATH as PATH,
	parseCommunityGoal,
	parseCommunityGoals,
} from "./parse-goals";

export type {
	CommunityGoalEntry,
	CommunityLoad,
	CommunityMe,
	CommunityTopMerc,
} from "./parse-goals";

const REFRESH_MS = 60_000;

export function useCommunityGoals(): {
	/** The last ask failed, and the goals are from before it. */
	failed: boolean;
	goals: CommunityGoalEntry[];
	load: CommunityLoad;
	/** Asks at once, in place of at the next minute. */
	retry: () => void;
	vote: (goalId: string, optionId: string) => Promise<boolean>;
} {
	// The last answer, kept between screens (goals-store.ts): this one starts
	// from it, so a boss already known is there from the first draw. Before
	// any ask has ended, the answer the server read for this page stands in
	// (goals-seed.tsx), so the first HTML already has the boss and nothing
	// drops in above the Today list a second later.
	const seed = useContext(GoalsSeed);
	const { failed, goals, load } = useSyncExternalStore(
		subscribeGoals,
		() => {
			const kept = readGoals();
			return kept.load === "loading" && seed ? seed : kept;
		},
		() => seed ?? readNoGoals()
	);
	// The seed becomes the kept answer, so a failed first ask keeps the boss
	// on screen as a failed later ask does.
	useEffect(() => {
		if (seed && readGoals().load === "loading") {
			goalsAnswered(seed.goals);
		}
	}, [seed]);

	const [turn, setTurn] = useState(0);
	const retry = useCallback(() => {
		goalsAskedAgain();
		setTurn((last) => last + 1);
	}, []);

	// Asks now and every minute while the tab shows; stops when the page goes.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `turn` asks again (Try again)
	useEffect(
		() =>
			pollCommunityGoals({
				everyMs: REFRESH_MS,
				fetcher: (url, init) => fetch(url, init),
				onAnswer: goalsAnswered,
				parse: parseCommunityGoals,
				skip: () => document.hidden,
				turn: goalVotes,
				url: new URL(PATH, env.NEXT_PUBLIC_SERVER_URL),
			}),
		[turn]
	);

	const vote = useCallback(async (goalId: string, optionId: string) => {
		try {
			const response = await fetch(
				new URL(
					`${PATH}/${encodeURIComponent(goalId)}/vote`,
					env.NEXT_PUBLIC_SERVER_URL
				),
				{
					body: JSON.stringify({ optionId }),
					credentials: "include",
					headers: { "Content-Type": "application/json" },
					method: "POST",
				}
			);
			const next = response.ok
				? parseCommunityGoal(await response.json())
				: null;
			if (next) {
				goalChanged(goalId, next);
			}
			return next !== null;
		} catch {
			return false;
		}
	}, []);

	return { failed: failed === true, goals, load, retry, vote };
}
