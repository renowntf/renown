"use client";

// Run stats for a map's records page (game-data run-stats.ts):
//   GET /api/renown/stats/maps                          all of Renown, by map
//   GET /api/renown/stats/maps/:map                     the map's totals
//   GET /api/renown/stats/competitive?scope=map&id=     its win ratios and times
//   GET /api/renown/stats/competitive?scope=player&id=  the signed-in merc's own
// Every answer is read by a parser here, so a malformed answer never reaches
// the screen. An API from before run stats answers 404: the stats stay hidden.

import { env } from "@renown/env/web";
import type {
	CompetitiveLine,
	CompetitiveStats,
	MapTotals,
	MapTotalsBoard,
	MapTotalsSheet,
	MissionTotals,
	RunTotals,
} from "@renown/game-data";
import {
	COMPETITIVE_SCOPES,
	emptyRunTotals,
	winRatio,
} from "@renown/game-data";
import { useEffect, useState } from "react";

type Raw = Record<string, unknown>;

function isRaw(value: unknown): value is Raw {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function whole(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? Math.floor(value)
		: 0;
}

function seconds(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? Math.round(value)
		: null;
}

function text(value: unknown): string | null {
	return typeof value === "string" && value.length > 0
		? value.slice(0, 96)
		: null;
}

function list(value: unknown): Raw[] {
	return Array.isArray(value) ? value.filter(isRaw).slice(0, 100) : [];
}

function parseLine(value: unknown): CompetitiveLine | null {
	if (!isRaw(value)) {
		return null;
	}
	const key = text(value.key);
	if (key === null) {
		return null;
	}
	const attempts = whole(value.attempts);
	const clears = Math.min(whole(value.clears), attempts);
	return {
		attempts,
		averageClearSeconds: seconds(value.averageClearSeconds),
		bestClearSeconds: seconds(value.bestClearSeconds),
		clears,
		key,
		map: text(value.map),
		winRatio: winRatio(clears, attempts),
	};
}

export function parseCompetitiveStats(value: unknown): CompetitiveStats | null {
	if (!isRaw(value)) {
		return null;
	}
	const overall = parseLine(value.overall);
	const scope = COMPETITIVE_SCOPES.find((entry) => entry === value.scope);
	if (!(overall && scope)) {
		return null;
	}
	const lines = (raw: unknown) =>
		list(raw).flatMap((entry) => {
			const line = parseLine(entry);
			return line ? [line] : [];
		});
	return {
		generatedAt: text(value.generatedAt) ?? new Date(0).toISOString(),
		id: text(value.id),
		maps: lines(value.maps),
		missions: lines(value.missions),
		overall,
		scope,
	};
}

function parseTotals(value: Raw): RunTotals {
	const runs = whole(value.runs);
	const last = text(value.lastPlayedAt);
	return {
		...emptyRunTotals(),
		clears: Math.min(whole(value.clears), runs),
		lastPlayedAt: last && !Number.isNaN(Date.parse(last)) ? last : null,
		mercSeconds: whole(value.mercSeconds),
		robotsDestroyed: whole(value.robotsDestroyed),
		runs,
		tanksDestroyed:
			typeof value.tanksDestroyed === "number"
				? whole(value.tanksDestroyed)
				: null,
		uniqueMercs: whole(value.uniqueMercs),
		wavesCleared: whole(value.wavesCleared),
	};
}

export function parseMapTotalsSheet(value: unknown): MapTotalsSheet | null {
	if (!(isRaw(value) && isRaw(value.map))) {
		return null;
	}
	const mapId = text(value.map.map);
	if (mapId === null) {
		return null;
	}
	const map: MapTotals = { map: mapId, ...parseTotals(value.map) };
	const missions: MissionTotals[] = list(value.missions).flatMap((entry) => {
		const mission = text(entry.mission);
		return mission ? [{ mission, ...parseTotals(entry) }] : [];
	});
	return {
		generatedAt: text(value.generatedAt) ?? new Date(0).toISOString(),
		map,
		missions,
	};
}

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

export function parseMapTotalsBoard(value: unknown): MapTotalsBoard | null {
	if (!(isRaw(value) && isRaw(value.total))) {
		return null;
	}
	const maps: MapTotals[] = list(value.maps).flatMap((entry) => {
		const map = text(entry.map);
		return map ? [{ map, ...parseTotals(entry) }] : [];
	});
	return {
		generatedAt: text(value.generatedAt) ?? new Date(0).toISOString(),
		maps,
		total: parseTotals(value.total),
	};
}

/** Every run on Renown's servers, all maps together; null when the API has none. */
export function useRenownTotals(): MapTotalsBoard | null {
	const [board, setBoard] = useState<MapTotalsBoard | null>(null);
	useEffect(() => {
		const controller = new AbortController();
		ask("/api/renown/stats/maps", parseMapTotalsBoard, controller.signal).then(
			(answer) => {
				if (!controller.signal.aborted) {
					setBoard(answer);
				}
			}
		);
		return () => controller.abort();
	}, []);
	return board;
}
