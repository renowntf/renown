// A board's route and what it asks the records API, with no React.

import {
	type BoardPicksAnswer,
	boardPickHasRows,
	pickShown,
	TIMER_ALL_TIME,
	TIMER_CATEGORIES,
	TIMER_TRACKS,
	type TimerBoard,
	type TimerCategory,
	type TimerMissionSummary,
	type TimerTrack,
} from "@renown/game-data";
import { missionByTimerId } from "@/lib/share-data";

import { BOARD_PAGE_SIZE, type RecordsRoute } from "../records-routes";

export type BoardRoute = Extract<RecordsRoute, { kind: "board" }>;

/** The furthest place the API pages to (apps/server routes/timer.ts). */
const MAX_OFFSET = 100_000;

/** The API path of one page of a board, for one period, of one region's
 *  mercs when the route names a region. */
export function boardPath(
	route: BoardRoute,
	period: string,
	offset: number,
	limit: number
): string {
	const query = new URLSearchParams({
		category: route.category,
		limit: String(limit),
		missionId: route.missionId,
		offset: String(Math.min(offset, MAX_OFFSET)),
		period,
		track: route.track,
	});
	if (route.region) {
		query.set("region", route.region);
	}
	return `/board?${query.toString()}`;
}

/** The board's last page, for an answer from past the end: runs but no rows
 *  (an old link, or runs taken off since). Null for any other answer. */
export function lastPageInstead(
	board: Pick<TimerBoard, "rows" | "total"> | null
): number | null {
	return board && board.rows.length === 0 && board.total > 0
		? Math.ceil(board.total / BOARD_PAGE_SIZE)
		: null;
}

/** The API path of the invalid runs of the same board. */
export function invalidPath(route: BoardRoute): string {
	const query = new URLSearchParams({
		category: route.category,
		missionId: route.missionId,
		period: route.period,
		track: route.track,
	});
	return `/invalid?${query.toString()}`;
}

const MAP_PREFIX = /^mvm_/;
const SEPARATORS = /[_-]+/g;

/**
 * A board's heading while the API has no title for it (no runs yet, or the
 * API is down): the mission's own name from the shared data, the same name
 * the page title uses, else the id made readable for a mission it lacks.
 */
export function fallbackTitle(missionId: string): string {
	const mission = missionByTimerId(missionId);
	if (mission) {
		return mission.name;
	}
	return missionId.replace(MAP_PREFIX, "").replaceAll(SEPARATORS, " ");
}

/** The earlier season an address asks for (a link shared while it ran), or
 *  null for all time and the running season. */
export function pastSeasonOf(period: string, seasonId: string): string | null {
	return period === TIMER_ALL_TIME || period === seasonId ? null : period;
}

/** The choices of a board page that hold a time, and the route they make. */
export interface BoardChoices {
	categories: TimerCategory[];
	periods: string[];
	/** The route asked for, moved onto choices that hold a time. */
	route: BoardRoute;
	tracks: TimerTrack[];
}

/** The mission's tracks with a time, in their order. */
export function timedTracks(
	missionId: string,
	timed: readonly TimerMissionSummary[]
): TimerTrack[] {
	return TIMER_TRACKS.filter((track) =>
		timed.some(
			(summary) => summary.missionId === missionId && summary.track === track
		)
	);
}

/** The track the page shows: the one asked for while it has a time, else
 *  the first that has. Its picks are read for it (board-entities-store.ts). */
export function boardTrack(
	asked: BoardRoute,
	timed: readonly TimerMissionSummary[]
): TimerTrack | null {
	return pickShown(timedTracks(asked.missionId, timed), asked.track);
}

/**
 * What a board page offers (board-gate.tsx): only the tracks, squad sizes
 * and periods that hold a time, read from the records index and the board
 * picks of the shown track (one read for every option). A choice asked for with none lands on
 * the first that has one. An earlier season is a choice only for an address
 * that asks for it. Null while the mission has no time at all.
 */
export function boardChoices(
	asked: BoardRoute,
	timed: readonly TimerMissionSummary[],
	picks: BoardPicksAnswer,
	seasonId: string
): BoardChoices | null {
	const tracks = timedTracks(asked.missionId, timed);
	const track = boardTrack(asked, timed);
	if (track === null) {
		return null;
	}
	const past = pastSeasonOf(asked.period, seasonId);
	const periods = [TIMER_ALL_TIME, seasonId, ...(past ? [past] : [])].filter(
		(entry) => boardPickHasRows(picks, null, entry)
	);
	const period = pickShown(periods, asked.period);
	if (period === null) {
		return null;
	}
	const categories = TIMER_CATEGORIES.filter((entry) =>
		boardPickHasRows(picks, entry, period)
	);
	const category = pickShown(categories, asked.category);
	if (category === null) {
		return null;
	}
	const moved =
		track !== asked.track ||
		period !== asked.period ||
		category !== asked.category;
	return {
		categories,
		periods,
		route: moved ? { ...asked, category, page: 1, period, track } : asked,
		tracks,
	};
}
