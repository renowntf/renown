// Run history answers: readers for the three read endpoints' answers, for
// the site (run-history.ts has the shapes, run-history-parse.ts the parts).
// Keep this file the same in both worktrees.

import type {
	MissionClearsPage,
	PlayerRunRow,
	PlayerRunsPage,
	RunHistory,
	RunOutcome,
	RunSessionLink,
} from "./run-history";
import {
	classOf,
	countOf,
	isBag,
	isoOf,
	listOf,
	missionClearOf,
	oneOf,
	textOf,
	waveRecordOf,
} from "./run-history-parse";

const OUTCOMES = [
	"cleared",
	"lost",
	"in progress",
] as const satisfies readonly RunOutcome[];
const MODES = ["rift", "expedition", "aot"] as const;

function sessionOf(value: unknown): RunSessionLink | null {
	if (!isBag(value) || typeof value.steamId !== "string" || !value.steamId) {
		return null;
	}
	return {
		completed: value.completed === true,
		displayName: textOf(value.displayName, "Unknown merc"),
		stars: countOf(value.stars),
		steamId: value.steamId,
		wavesCompleted: listOf(
			value.wavesCompleted,
			(wave) => countOf(wave) || null
		),
	};
}

/** GET /api/renown/runs/:serverId/:runId, or null when malformed. */
export function parseRunHistory(value: unknown): RunHistory | null {
	if (!isBag(value)) {
		return null;
	}
	const runId = textOf(value.runId);
	const serverId = textOf(value.serverId);
	if (!(runId && serverId)) {
		return null;
	}
	return {
		clear: value.clear ? missionClearOf(value.clear) : null,
		endedAt: isoOf(value.endedAt),
		map: textOf(value.map),
		missionId: textOf(value.missionId),
		mode: oneOf(MODES, value.mode) ?? "rift",
		outcome: oneOf(OUTCOMES, value.outcome) ?? "in progress",
		runId,
		seasonNumber: countOf(value.seasonNumber),
		serverId,
		sessions: listOf(value.sessions, sessionOf),
		startedAt: isoOf(value.startedAt),
		waves: listOf(value.waves, waveRecordOf),
	};
}

/** GET /api/renown/missions/:missionId/clears, or null when malformed. */
export function parseMissionClears(value: unknown): MissionClearsPage | null {
	if (!(isBag(value) && Array.isArray(value.clears))) {
		return null;
	}
	return {
		clears: listOf(value.clears, missionClearOf),
		missionId: textOf(value.missionId),
		next: textOf(value.next) || null,
		view: value.view === "firsts" ? "firsts" : "latest",
	};
}

export function playerRunRowOf(value: unknown): PlayerRunRow | null {
	if (!isBag(value)) {
		return null;
	}
	const runId = textOf(value.runId);
	const serverId = textOf(value.serverId);
	if (!(runId && serverId)) {
		return null;
	}
	return {
		classes: listOf(value.classes, classOf),
		endedAt: isoOf(value.endedAt),
		firstClear: value.firstClear === true,
		map: textOf(value.map),
		missionId: textOf(value.missionId),
		mode: oneOf(MODES, value.mode) ?? "rift",
		outcome: oneOf(OUTCOMES, value.outcome) ?? "in progress",
		runId,
		serverId,
		startedAt: isoOf(value.startedAt),
		waves: countOf(value.waves),
		wavesWon: countOf(value.wavesWon),
	};
}

/** GET /api/renown/players/:steamId/runs, or null when malformed. */
export function parsePlayerRuns(value: unknown): PlayerRunsPage | null {
	if (!(isBag(value) && Array.isArray(value.runs))) {
		return null;
	}
	return {
		next: textOf(value.next) || null,
		runs: listOf(value.runs, playerRunRowOf),
		steamId: textOf(value.steamId),
	};
}
