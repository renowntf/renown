"use client";

// The four leaderboards of one region's mercs. The portal's own snapshot
// holds everyone's; a region is asked for when a visitor picks it.

import {
	LEADERBOARD_SCOPES,
	type LeaderboardSnapshot,
	type PlayerRegionId,
} from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";

import { fetchRegionLeaderboards } from "./portal/leaderboard-entries";
import type { BoardsStatus } from "./portal/leaderboard-words";
import { useLoadAgain } from "./use-load-again";

/** The region's boards; nothing without a region, while they load, or for a
 *  board that did not answer. "failed" is one board or more without one. */
export function useRegionLeaderboards(region: PlayerRegionId | null): {
	boards: Partial<LeaderboardSnapshot>;
	/** Asks for the region's boards again. */
	retry: () => void;
	status: BoardsStatus;
} {
	const [turn, setTurn] = useState(0);
	const [held, setHeld] = useState<{
		boards: Partial<LeaderboardSnapshot>;
		region: PlayerRegionId;
	} | null>(null);
	const retry = useCallback(() => {
		setHeld(null);
		setTurn((last) => last + 1);
	}, []);
	useLoadAgain(retry);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `turn` asks again (Try again)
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
	}, [region, turn]);
	if (!region) {
		return { boards: {}, retry, status: "ready" };
	}
	if (held?.region !== region) {
		return { boards: {}, retry, status: "loading" };
	}
	const { boards } = held;
	const whole = LEADERBOARD_SCOPES.every((scope) => boards[scope]);
	return { boards, retry, status: whole ? "ready" : "failed" };
}
