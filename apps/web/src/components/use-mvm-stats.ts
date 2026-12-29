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
	| { status: "loading" }
	| { status: "missing" }
	| { data: T; status: "ready" };

const KEEP_MS = 30_000;

const shared = new Map<string, { at: number; promise: Promise<unknown> }>();

function loadAnswer<T>(
	path: string,
	parse: (value: unknown) => T | null
): Promise<T | null> {
	const known = shared.get(path);
	if (known && Date.now() - known.at < KEEP_MS) {
		return known.promise as Promise<T | null>;
	}
	const promise = fetch(new URL(path, env.NEXT_PUBLIC_SERVER_URL), {
		cache: "no-store",
	})
		.then((response) => (response.ok ? response.json() : null))
		.then((value: unknown) => (value === null ? null : parse(value)))
		.catch(() => {
			// No answer: try again next time.
			shared.delete(path);
			return null;
		});
	shared.set(path, { at: Date.now(), promise });
	return promise;
}

function useStatAnswer<T>(
	path: string | null,
	parse: (value: unknown) => T | null
): StatLoad<T> {
	const [load, setLoad] = useState<StatLoad<T>>({ status: "loading" });
	useEffect(() => {
		if (!path) {
			setLoad({ status: "missing" });
			return;
		}
		let live = true;
		setLoad({ status: "loading" });
		loadAnswer(path, parse).then((data) => {
			if (live) {
				setLoad(data ? { data, status: "ready" } : { status: "missing" });
			}
		});
		return () => {
			live = false;
		};
	}, [path, parse]);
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
