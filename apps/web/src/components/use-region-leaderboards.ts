"use client";

// The four leaderboards of one region's mercs. The portal's own snapshot
// holds everyone's; a region is asked for when a visitor picks it.

import type { LeaderboardSnapshot, PlayerRegionId } from "@renown/game-data";
import { useEffect, useState } from "react";

import { fetchRegionLeaderboards } from "./portal/leaderboard-entries";

/** The region's boards; nothing without a region, while they load, or for a
 *  board that did not answer. */
export function useRegionLeaderboards(
	region: PlayerRegionId | null
): Partial<LeaderboardSnapshot> {
	const [held, setHeld] = useState<{
		boards: Partial<LeaderboardSnapshot>;
		region: PlayerRegionId;
	} | null>(null);
	useEffect(() => {
		if (!region) {
			return;
		}
		const controller = new AbortController();
		fetchRegionLeaderboards(region, controller.signal)
			.then((boards) => setHeld({ boards, region }))
			.catch(() => {
				if (!controller.signal.aborted) {
					setHeld({ boards: {}, region });
				}
			});
		return () => controller.abort();
	}, [region]);
	return held && held.region === region ? held.boards : {};
}
