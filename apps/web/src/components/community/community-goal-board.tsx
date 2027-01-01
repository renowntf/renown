"use client";

// The community contract on its own Contracts tab (contracts-place.ts,
// /contracts#community-goal): the whole fight against the season's robot
// right on the wall (community-view.tsx), no dialog to open or close. Every
// link to the fight, the old /community page and the goal's cards elsewhere
// (community-goal-card.tsx) land here (goal-address.ts).
//
// The tab itself carries the boss's health left (community-boss-health.tsx),
// as the Drawer tab carries today's tally, so the fight's state shows from
// any Contracts tab.

import { CommunityView } from "./community-view";
import { useCommunityGoals } from "./use-community-goals";

import "../../styles/community/contract-tab.css";

export function CommunityGoalBoard({
	authenticated,
}: {
	authenticated: boolean;
}) {
	const { failed, goals, load, retry, vote } = useCommunityGoals();
	return (
		<div className="cgx">
			<CommunityView
				authenticated={authenticated}
				failed={failed}
				goals={goals}
				load={load}
				onRetry={retry}
				vote={vote}
			/>
		</div>
	);
}
