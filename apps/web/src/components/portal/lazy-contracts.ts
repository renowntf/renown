"use client";

// The tabs of Contracts behind the ConTracker, each its own chunk: the
// community fight, the daily duty, the missions and mastery. The page opens on
// the ConTracker, which draws none of them, so it does not wait for their
// code; warm-later.ts fetches them after the page, so opening one does not
// wait either. An address of one of them (contracts-place.ts) starts its chunk
// with the page's own code. The Drawer shares its code with the ConTracker,
// and the season's contracts are a few lines, so those two stay with the page.
// The import stands inside dynamic(), as in lazy-home.ts.

import dynamic from "next/dynamic";

import { warmLater } from "../shell/warm-later";
import { type ContractsTab, contractsTabOfHash } from "./contracts-place";

export const CommunityGoalBoard = dynamic(() =>
	import("../community/community-goal-board").then(
		(module) => module.CommunityGoalBoard
	)
);
export const DailyDutyBoard = dynamic(() =>
	import("./daily-duty").then((module) => module.DailyDutyBoard)
);
export const MasteryBoards = dynamic(() =>
	import("./contracts-view-mastery").then((module) => module.MasteryBoards)
);
export const MissionContracts = dynamic(() =>
	import("./contracts-view-missions").then((module) => module.MissionContracts)
);

const TAB_CODE = {
	community: () => import("../community/community-goal-board"),
	duty: () => import("./daily-duty"),
	mastery: () => import("./contracts-view-mastery"),
	missions: () => import("./contracts-view-missions"),
} satisfies Partial<Record<ContractsTab, () => Promise<unknown>>>;

/** The code a tab brings in when it opens, or null when the page has it. */
export function tabCode(tab: ContractsTab): (() => Promise<unknown>) | null {
	return tab in TAB_CODE ? TAB_CODE[tab as keyof typeof TAB_CODE] : null;
}

if (typeof window !== "undefined") {
	// A chunk that did not come is asked for again when its tab is drawn.
	tabCode(contractsTabOfHash(window.location.hash))?.().catch(() => undefined);
}

warmLater(...Object.values(TAB_CODE));
