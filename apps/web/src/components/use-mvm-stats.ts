"use client";

// MvM stats from the API (game-data mvm-stats.ts):
//   GET /api/renown/stats/player/:steamId               one merc, career and season
//   GET /api/renown/stats/board?stat=&scope=&country=&region=
//                                                       top 50 of one stat
//   GET /api/renown/stats/community                     every merc added up
// Public answers, read by the game-data parsers. An API from before these
// stats answers 404: the screens show their empty state.
//
// The tabs and the player page ask for the same answers again and again, so
// one fetch per address is shared for a short while.

import { env } from "@renown/env/web";
import type {
	CatalogStatKey,
	ClassStatSheet,
	CommunityStatsAnswer,
	PlayerRegionId,
	StatBoardAnswer,
	StatScope,
} from "@renown/game-data";
import {
	parseClassStatSheet,
	parseCommunityStats,
	parseStatBoard,
} from "@renown/game-data";
import { useEffect, useState } from "react";

import { statBoardPath } from "./mvm-stats-view";

export type StatLoad<T> =
	/** The API did not answer: `retry` asks again. */
	| { retry: () => void; status: "failed" }
	| { status: "loading" }
	| { status: "missing" }
	| { data: T; status: "ready" };

const KEEP_MS = 30_000;

/** An answer the API could not give now (busy, down): asking again helps. A
 * 404 is an API from before these stats, which has none. */
function isOutage(status: number): boolean {
	return status === 429 || status >= 500;
}

const shared = new Map<string, { at: number; promise: Promise<unknown> }>();

function loadAnswer<T>(
	path: string,
	parse: (value: unknown) => T | null
): Promise<T | null | "failed"> {
	const known = shared.get(path);
	if (known && Date.now() - known.at < KEEP_MS) {
		return known.promise as Promise<T | null | "failed">;
	}
	const promise = fetch(new URL(path, env.NEXT_PUBLIC_SERVER_URL), {
		cache: "no-store",
	})
		.then(async (response) => {
			if (isOutage(response.status)) {
				throw new Error(`The API answered ${response.status}`);
			}
			return response.ok ? parse(await response.json()) : null;
		})
		.catch(() => {
			// No answer: ask again next time.
			shared.delete(path);
			return "failed" as const;
		});
	shared.set(path, { at: Date.now(), promise });
	return promise;
}

function useStatAnswer<T>(
	path: string | null,
	parse: (value: unknown) => T | null
): StatLoad<T> {
	const [load, setLoad] = useState<StatLoad<T>>({ status: "loading" });
	const [tries, setTries] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `tries` asks again
	useEffect(() => {
		if (!path) {
			setLoad({ status: "missing" });
			return;
		}
		let live = true;
		setLoad({ status: "loading" });
		loadAnswer(path, parse).then((data) => {
			if (!live) {
				return;
			}
			if (data === "failed") {
				setLoad({
					retry: () => setTries((count) => count + 1),
					status: "failed",
				});
				return;
			}
			setLoad(data ? { data, status: "ready" } : { status: "missing" });
		});
		return () => {
			live = false;
		};
	}, [path, parse, tries]);
	return load;
}

/** One merc's stat sheet, with their places in the class stats; missing
 *  without a Steam ID. */
export function usePlayerStatSheet(
	steamId: string | null
): StatLoad<ClassStatSheet> {
	return useStatAnswer(
		steamId ? `/api/renown/stats/player/${encodeURIComponent(steamId)}` : null,
		parseClassStatSheet
	);
}

/** The top 50 of one stat, career or season, everywhere, one country or
 *  one region. */
export function useStatBoard(
	stat: CatalogStatKey,
	scope: StatScope,
	country: string | null = null,
	region: PlayerRegionId | null = null
): StatLoad<StatBoardAnswer> {
	return useStatAnswer(
		statBoardPath(stat, scope, country, region),
		parseStatBoard
	);
}

/** Every merc's stats added up. */
export function useCommunityStats(): StatLoad<CommunityStatsAnswer> {
	return useStatAnswer("/api/renown/stats/community", parseCommunityStats);
}
