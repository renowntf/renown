// Whether an address of the boards may be shown as a way in (a link, a tab,
// a line of the sitemap): the page is open (board-kinds.ts), the view it
// names is open (board-views.ts) and the thing it stands for has rows
// (board-rows.ts, board-answers.ts). The proxy answers the address itself
// the same way, reading each thing from the API (apps/web lib/records-gate.ts).

import { type LevelPicksAnswer, levelBoardHasRows } from "./board-answers";
import { type BoardKinds, pageOpen } from "./board-kinds";
import { boardPlaceOf } from "./board-pages";
import {
	hasRows,
	mapHasRuns,
	missionHasTime,
	type RowsOf,
	seasonHasTimes,
} from "./board-rows";
import {
	LEVEL_SCOPE_KINDS,
	RECORDS_VIEWS,
	STATS_VIEWS,
	viewOpen,
} from "./board-views";
import { isLevelBoardScope } from "./level-boards";
import { isRecordsPath } from "./records-gate";
import type { MapTotalsBoard } from "./run-stats";
import { isTimerTrack, TIMER_ALL_TIME, type TimerTrack } from "./timer";
import type { TimerIndex } from "./timer-api";

/** Where an address's path ends. */
const QUERY_OR_HASH = /[?#]/;

/** The query of an address, without its hash. */
function queryOf(href: string): URLSearchParams {
	return new URLSearchParams(href.split("#")[0]?.split("?")[1] ?? "");
}

/** The track a board address names, if any: a link to one track opens only
 *  while that track has a time (the page itself, with no track, shows its
 *  first track that has one). */
function trackOf(query: URLSearchParams): TimerTrack | undefined {
	const track = query.get("track");
	return isTimerTrack(track) ? track : undefined;
}

/** What a reader knows of the boards: each kind, the maps with runs, the
 *  missions with times, the level boards with rows and the mercs with a
 *  page. Unknown (null, empty) counts as no rows. */
export interface BoardsKnown {
	index: TimerIndex | null;
	kinds: BoardKinds;
	levels: LevelPicksAnswer | null;
	maps: MapTotalsBoard | null;
	mercs: ReadonlySet<string>;
}

/** True when a board of this kind shows: its kind and its own rows have
 *  rows. Every board on the site is decided here. */
export function boardShown(
	kinds: BoardKinds,
	kind: keyof BoardKinds,
	rows: RowsOf
): boolean {
	return kinds[kind] && hasRows(rows);
}

/** /records?view=ranking&period=...: the view, and for the ranking a
 *  season that has a time. No view is the hub, open with its page. */
function hubOpen(query: URLSearchParams, known: BoardsKnown): boolean {
	const view = query.get("view");
	if (view === null) {
		return true;
	}
	const entry = RECORDS_VIEWS.find((item) => item.id === view);
	if (!(entry && viewOpen(entry, known.kinds))) {
		return false;
	}
	const period = query.get("period");
	return (
		view !== "ranking" ||
		period === null ||
		period === TIMER_ALL_TIME ||
		seasonHasTimes(known.index)
	);
}

/** /stats#classes: a sub-tab, open while one of its kinds has rows. */
function statsTabOpen(hash: string, known: BoardsKnown): boolean {
	const entry = STATS_VIEWS.find((item) => item.id === hash);
	return entry === undefined || viewOpen(entry, known.kinds);
}

/** /stats?board=class&class=pyro: a level board, open with rows on it. */
function statsOpen(href: string, known: BoardsKnown): boolean {
	if (!statsTabOpen(href.split("#")[1] ?? "", known)) {
		return false;
	}
	const query = queryOf(href);
	const scope = query.get("board");
	if (scope === null) {
		return true;
	}
	if (!(isLevelBoardScope(scope) && known.kinds[LEVEL_SCOPE_KINDS[scope]])) {
		return false;
	}
	const id = scope === "weapon" ? query.get("weapon") : query.get("class");
	return (
		known.levels !== null &&
		levelBoardHasRows(known.levels, scope, scope === "classes" ? null : id)
	);
}

/**
 * True for an address that is no board page at all, or a board page that is
 * open now. A run is linked only from the timed boards that hold it, so its
 * page is open with them.
 */
export function boardPathOpen(href: string, known: BoardsKnown): boolean {
	const path = href.split(QUERY_OR_HASH)[0] ?? "";
	const place = boardPlaceOf(path);
	if (!place) {
		return !isRecordsPath(path);
	}
	if (!pageOpen(place.page, known.kinds)) {
		return false;
	}
	const id = place.entity ?? "";
	const query = queryOf(href);
	switch (place.page) {
		case "stats":
			return statsOpen(href, known);
		case "records":
			return hubOpen(query, known);
		case "recordsMap":
			return mapHasRuns(known.maps, id);
		case "recordsMission":
			return missionHasTime(known.index, id, trackOf(query));
		case "recordsPlayer":
			return known.mercs.has(id);
		default:
			return true;
	}
}
