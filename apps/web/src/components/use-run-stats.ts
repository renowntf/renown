"use client";

// Run stats for a map's records page (game-data run-stats.ts):
//   GET /api/renown/stats/maps/:map                     the map's totals
//   GET /api/renown/stats/competitive?scope=map&id=     its win ratios and times
//   GET /api/renown/stats/competitive?scope=player&id=  the signed-in merc's own
// Every answer is read by a parser of run-stats-parse.ts, so a malformed
// answer never reaches the screen. An API from before run stats answers 404:
// the stats stay hidden.

import { env } from "@renown/env/web";
import type { CompetitiveStats, MapTotalsSheet } from "@renown/game-data";
import { useEffect, useState } from "react";

import { parseCompetitiveStats, parseMapTotalsSheet } from "./run-stats-parse";

/** Asks once; null when the API has none, refused, or could not be reached. */
async function ask<T>(
	path: string,
	parse: (value: unknown) => T | null,
	signal: AbortSignal
): Promise<T | null> {
	try {
		const response = await fetch(new URL(path, env.NEXT_PUBLIC_SERVER_URL), {
			signal,
		});
		return response.ok ? parse(await response.json()) : null;
	} catch {
		return null;
	}
}

export interface MapRunStats {
	/** The map's win ratios and clear times, by mission. */
	competitive: CompetitiveStats | null;
	/** The signed-in merc's own, on every map. */
	mine: CompetitiveStats | null;
	status: "loading" | "ready";
	totals: MapTotalsSheet | null;
}

export function useMapRunStats(
	mapId: string,
	steamId: string | null
): MapRunStats {
	const [stats, setStats] = useState<MapRunStats>({
		competitive: null,
		mine: null,
		status: "loading",
		totals: null,
	});

	useEffect(() => {
		const controller = new AbortController();
		setStats({
			competitive: null,
			mine: null,
			status: "loading",
			totals: null,
		});
		const map = encodeURIComponent(mapId);
		Promise.all([
			ask(
				`/api/renown/stats/maps/${map}`,
				parseMapTotalsSheet,
				controller.signal
			),
			ask(
				`/api/renown/stats/competitive?scope=map&id=${map}`,
				parseCompetitiveStats,
				controller.signal
			),
			steamId
				? ask(
						`/api/renown/stats/competitive?scope=player&id=${encodeURIComponent(steamId)}`,
						parseCompetitiveStats,
						controller.signal
					)
				: Promise.resolve(null),
		]).then(([totals, competitive, mine]) => {
			if (!controller.signal.aborted) {
				setStats({ competitive, mine, status: "ready", totals });
			}
		});
		return () => controller.abort();
	}, [mapId, steamId]);

	return stats;
}
