"use client";

// Which stats a merc shows in their profile hero: keys only, up to six, read
// with `GET /api/renown/profile/player/:steamId` and saved with
// `POST /api/renown/profile`. The numbers come from the live stats.

import { env } from "@renown/env/web";
import { parseProfileStats } from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";

const NO_PICKS: readonly string[] = [];

interface Picks {
	keys: readonly string[];
	steamId: string;
}

export interface ProfileStats {
	/** The answer is in, or could not be had. */
	done: boolean;
	picks: readonly string[];
	/** Saves your own picks; false when nothing was saved. */
	save: (next: readonly string[]) => Promise<boolean>;
}

/** The picks of one merc; none without a Steam id. */
export function useProfileStats(steamId: string | null): ProfileStats {
	const [load, setLoad] = useState<Picks | null>(null);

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
			.then((answer: unknown) =>
				setLoad({ keys: parseProfileStats(answer) ?? NO_PICKS, steamId })
			)
			.catch(() => {
				// No answer: the usual six stand in.
				if (!controller.signal.aborted) {
					setLoad({ keys: NO_PICKS, steamId });
				}
			});
		return () => controller.abort();
	}, [steamId]);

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
				setLoad({ keys: kept, steamId });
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
		picks: mine?.keys ?? NO_PICKS,
		save,
	};
}
