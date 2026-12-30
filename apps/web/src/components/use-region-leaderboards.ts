"use client";

// The four leaderboards of one region's mercs. The portal's own snapshot
// holds everyone's; a region is asked for when a visitor picks it.

import {
	LEADERBOARD_SCOPES,
	type LeaderboardSnapshot,
	type PlayerRegionId,
} from "@renown/game-data";
import { useEffect, useState } from "react";

import { fetchRegionLeaderboards } from "./portal/leaderboard-entries";
import type { BoardsStatus } from "./portal/leaderboard-words";

/** The region's boards; nothing without a region, while they load, or for a
 *  board that did not answer. "failed" is one board or more without one. */
export function useRegionLeaderboards(region: PlayerRegionId | null): {
	boards: Partial<LeaderboardSnapshot>;
	status: BoardsStatus;
} {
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
	if (!region) {
		return { boards: {}, status: "ready" };
	}
	if (held?.region !== region) {
		return { boards: {}, status: "loading" };
	}
	const { boards } = held;
	const whole = LEADERBOARD_SCOPES.every((scope) => boards[scope]);
	return { boards, status: whole ? "ready" : "failed" };
}
