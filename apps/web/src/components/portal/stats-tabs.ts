"use client";

// Which Stats sub-tabs have a board with rows now (game-data board-views.ts):
// each is read from the same rows its boards show, so a tab never leads to
// an empty screen.

import {
	classesWithPlay,
	type PortalSnapshot,
	STATS_VIEWS,
	type StatsSubTab,
} from "@renown/game-data";
import { useBoardsShown } from "../board-gate";
import { useBoardKinds } from "../records-gate-store";
import { useLevelsLoad } from "../use-levels";
import { useLevelChoices } from "./level-boards";
import { useLeaderboardScopes } from "./stats-leaderboards";
import { liveServers } from "./stats-side";

/** The open sub-tabs, in their order, and whether the boards tab holds a
 *  leaderboard: with only Right now and Latest runs it is the merc
 *  activity, and its name says so. */
export function useStatsTabs(
	snapshot: PortalSnapshot,
	authenticated: boolean
): { leaderboards: boolean; tabs: StatsSubTab[] } {
	const shown = useBoardsShown();
	const kinds = useBoardKinds().value;
	const scopes = useLeaderboardScopes(snapshot);
	const levelChoices = useLevelChoices();
	const mine = useLevelsLoad(authenticated);
	const leaderboards = scopes.length > 0 || levelChoices.open.length > 0;
	const boards =
		leaderboards ||
		shown("servers", liveServers(snapshot)) ||
		shown("runs", snapshot.recentRuns);
	// Signed out, the sign-in strip asks for the merc's own levels.
	const classes = authenticated
		? shown("levels", classesWithPlay(mine.answer?.classes))
		: kinds.levels;
	// The MvM scoreboard totals: open while any merc has one counted.
	const mvm = kinds.mvmStats;
	const tabs: Record<StatsSubTab, boolean> = {
		// The merc's own coins stand beside the boards while one has rows.
		achievements: boards || classes || mvm,
		boards,
		classes,
		mvm,
	};
	return {
		leaderboards,
		tabs: STATS_VIEWS.map((view) => view.id).filter((tab) => tabs[tab]),
	};
}
