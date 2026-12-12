"use client";

// Which of the Records views that were the Stats sub-tabs have a board with
// rows now (game-data board-views.ts): each is read from the same rows its
// boards show, so a view never leads to an empty screen.

import { classesWithPlay, type PortalSnapshot } from "@renown/game-data";
import { useBoardsShown } from "../board-gate";
import { useBoardKinds } from "../records-gate-store";
import { useLevelsLoad } from "../use-levels";
import { useLevelChoices } from "./level-boards";
import { useLeaderboardScopes } from "./stats-leaderboards";
import { liveServers } from "./stats-side";

/** The Records views the old Stats sub-tabs became. */
export type StatsViewId = "achievements" | "classes" | "leaderboards" | "mvm";

/** Which of those views are open, and whether Leaderboards holds a
 *  leaderboard: with only Right now and Latest runs it is the merc
 *  activity, and its name says so. */
export function useStatsTabs(
	snapshot: PortalSnapshot,
	authenticated: boolean
): { leaderboards: boolean; open: Record<StatsViewId, boolean> } {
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
	return {
		leaderboards,
		open: {
			// The merc's own coins stand beside the boards while one has rows.
			achievements: boards || classes || mvm,
			classes,
			leaderboards: boards,
			mvm,
		},
	};
}
