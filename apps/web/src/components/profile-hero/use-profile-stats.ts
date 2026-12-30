"use client";

// Which stats a merc shows in their profile hero: keys only, up to six, read
// with `GET /api/renown/profile/player/:steamId` and saved with
// `POST /api/renown/profile`. The numbers come from the live stats.

import { env } from "@renown/env/web";
import { parseProfileStats } from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";

const NO_PICKS: readonly string[] = [];

interface Picks {
	/** The picks could not be read: `keys` says nothing about them. */
	failed: boolean;
	keys: readonly string[];
	steamId: string;
}

export interface ProfileStats {
	/** The answer is in, or could not be had. */
	done: boolean;
	/** The picks could not be read, so the usual six stand in. */
	failed: boolean;
	picks: readonly string[];
	/** Asks again after a failure. */
	retry: () => void;
	/** Saves your own picks; false when nothing was saved. */
	save: (next: readonly string[]) => Promise<boolean>;
}

/** What an answer to the read means; null when none could be read. */
export function picksFrom(answer: unknown, steamId: string): Picks {
	const keys = parseProfileStats(answer);
	return { failed: keys === null, keys: keys ?? NO_PICKS, steamId };
}

/** The picks of one merc; none without a Steam id. */
export function useProfileStats(steamId: string | null): ProfileStats {
	const [load, setLoad] = useState<Picks | null>(null);
	const [turn, setTurn] = useState(0);
	const retry = useCallback(() => setTurn((count) => count + 1), []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: turn asks again
	useEffect(() => {
		if (!steamId) {
			return;
		}
		const controller = new AbortController();
		fetch(
			new URL(
				`/api/renown/profile/player/${encodeURIComponent(steamId)}`,
				env.NEXT_PUBLIC_SERVER_URL
			),
			{ cache: "no-store", signal: controller.signal }
		)
			.then((response) => (response.ok ? response.json() : null))
			.catch(() => null)
			.then((answer: unknown) => {
				if (!controller.signal.aborted) {
					setLoad(picksFrom(answer, steamId));
				}
			});
		return () => controller.abort();
	}, [steamId, turn]);

	const save = useCallback(
		async (next: readonly string[]): Promise<boolean> => {
			if (!steamId) {
				return false;
			}
			try {
				const response = await fetch(
					new URL("/api/renown/profile", env.NEXT_PUBLIC_SERVER_URL),
					{
						body: JSON.stringify({ statDisplays: next }),
						credentials: "include",
						headers: { "content-type": "application/json" },
						method: "POST",
					}
				);
				const kept = response.ok
					? parseProfileStats(await response.json())
					: null;
				if (!kept) {
					return false;
				}
				// The hero shows what the API kept.
				setLoad({ failed: false, keys: kept, steamId });
				return true;
			} catch {
				return false;
			}
		},
		[steamId]
	);

	const mine = load?.steamId === steamId ? load : null;
	return {
		done: mine !== null,
		failed: mine?.failed ?? false,
		picks: mine?.keys ?? NO_PICKS,
		retry,
		save,
	};
}
