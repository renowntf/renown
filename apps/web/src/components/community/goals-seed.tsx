"use client";

// The community goals as the server read them for this page (app/page.tsx
// and the other lobby pages, lib/goals-seed-server.ts). useCommunityGoals
// starts from them until its own first ask ends, so the server's HTML and
// the browser's first draw already show the boss card: before, the card
// came in a second or two after the page and pushed the whole Today list
// down (a layout shift). Null: the server has no answer, and the site asks
// as it always did.

import { createContext, type ReactNode, useMemo } from "react";

import type { GoalsAnswer } from "./goals-store";
import type { CommunityGoalEntry } from "./parse-goals";

export const GoalsSeed = createContext<GoalsAnswer | null>(null);

export function GoalsSeedProvider({
	children,
	goals,
}: {
	children: ReactNode;
	goals: CommunityGoalEntry[] | null | undefined;
}) {
	const seed = useMemo<GoalsAnswer | null>(
		() => (goals ? { goals, load: "live" } : null),
		[goals]
	);
	return <GoalsSeed.Provider value={seed}>{children}</GoalsSeed.Provider>;
}
