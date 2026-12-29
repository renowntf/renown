"use client";

// Stats > MvM stats: the TF2 MvM scoreboard totals (game-data mvm-stats.ts),
// the signed-in merc's own sheet and class stats, every merc added up and the
// stat boards.
// The tab opens only while a merc has a stat counted (board kind mvmStats,
// stats-tabs.ts); the screen and each part are left out whole while that
// kind has no rows. While the totals are on their way, skeleton bars stand
// where they will be.

import type { SeasonConfig } from "@renown/game-data";

import { useBoardOpen } from "../records-gate-store";
import { SkelLines } from "../skeleton-bars";
import { useCommunityStats } from "../use-mvm-stats";
import { MyClassStats } from "./class-stats";
import { MvmStatBoards } from "./mvm-stat-boards";
import { CommunityMvmStats, MyMvmStats } from "./mvm-stats";

const WAIT_WIDTHS = ["30%", "100%", "100%", "70%"] as const;

export function MvmStatsScreen({
	authenticated,
	season,
	steamId,
}: {
	authenticated: boolean;
	/** The running season, from the season config, to name the season scope. */
	season: Pick<SeasonConfig, "id" | "label">;
	steamId: string | null;
}) {
	const community = useCommunityStats();
	const open = useBoardOpen("mvmStats");
	if (!open) {
		return null;
	}
	if (community.status === "loading") {
		return (
			<SkelLines
				height={28}
				label="Opening the MvM stats"
				widths={WAIT_WIDTHS}
			/>
		);
	}
	return (
		<>
			<MyMvmStats
				authenticated={authenticated}
				season={season}
				steamId={steamId}
			/>
			<MyClassStats season={season} steamId={authenticated ? steamId : null} />
			<CommunityMvmStats season={season} />
			<MvmStatBoards mySteamId={steamId} season={season} />
		</>
	);
}
