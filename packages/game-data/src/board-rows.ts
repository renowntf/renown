// Whether a board has rows, one predicate per kind of row data (board-kinds.ts).
// The site reads its boards, its pickers and its page answers through these,
// so a board, the ways in to it and its page agree. Nothing known (still
// loading, a failed read) counts as no rows.

import type { ClassLevelEntry } from "./levels-answer";
import type { MapTotalsBoard } from "./run-stats";
import type { TimerTrack } from "./timer";
import type { TimerIndex, TimerMissionSummary } from "./timer-api";

/** Rows of any board: a list, a count, or nothing known yet. */
export type RowsOf = readonly unknown[] | number | null | undefined;

/** True for a list with an item or a count above zero. */
export function hasRows(rows: RowsOf): boolean {
	if (typeof rows === "number") {
		return rows > 0;
	}
	return Array.isArray(rows) && rows.length > 0;
}

/** The classes a merc has played: XP or seconds above zero. A levels
 *  answer lists all nine classes, so only these are rows of a class table.
 *  Wider than the level boards on purpose, which rank XP alone: a class
 *  played for a while with no XP yet is still a row of the merc's own
 *  table, shown once the levels kind is open. */
export function classesWithPlay(
	classes: readonly ClassLevelEntry[] | null | undefined
): ClassLevelEntry[] {
	return (classes ?? []).filter(
		(entry) => entry.totalXp > 0 || entry.seconds > 0
	);
}

/** The maps with at least one run, from GET /api/renown/stats/maps. */
export function mapsWithRuns(board: MapTotalsBoard | null): Set<string> {
	return new Set(
		(board?.maps ?? []).filter((map) => map.runs > 0).map((map) => map.map)
	);
}

/** True when the map has at least one run. */
export function mapHasRuns(
	board: MapTotalsBoard | null,
	mapId: string
): boolean {
	return mapsWithRuns(board).has(mapId);
}

/** A mission track with at least one timed clear. */
export function summaryHasTime(summary: TimerMissionSummary): boolean {
	return summary.finishers > 0 && summary.record !== null;
}

/** The mission boards with a time on them, from GET /api/renown/timer. */
export function timedSummaries(
	index: TimerIndex | null
): TimerMissionSummary[] {
	return (index?.missions ?? []).filter(summaryHasTime);
}

/** True when the mission (on one track, or on any) has a timed clear. */
export function missionHasTime(
	index: TimerIndex | null,
	missionId: string,
	track?: TimerTrack
): boolean {
	return timedSummaries(index).some(
		(summary) =>
			summary.missionId === missionId &&
			(track === undefined || summary.track === track)
	);
}

/** True when any board holds a time from the current season. */
export function seasonHasTimes(index: TimerIndex | null): boolean {
	return timedSummaries(index).some((summary) => summary.seasonRecord !== null);
}
