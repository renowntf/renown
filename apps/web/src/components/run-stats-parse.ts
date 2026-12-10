// Run stats as the API answers them (game-data run-stats.ts): every answer
// is read by a parser here, so a malformed one never reaches the screen.
// Shared by the hooks (use-run-stats.ts) and the server's own reads (the
// proxy and the sitemap). No requests here.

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
