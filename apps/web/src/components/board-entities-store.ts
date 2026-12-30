"use client";

// What the site knows of each map, mission, merc and picker option, so a way
// in shows only while its board has rows (game-data board-rows.ts and
// board-answers.ts). Each is one shared read for every option on the page:
//   GET /api/renown/stats/maps                the maps with runs
//   GET /api/renown/timer                     the missions with a time
//   GET /api/renown/records/level-picks       the level boards with rows
//   GET /api/renown/records/board-picks       one mission track's boards
//   GET /api/renown/records/mercs?ids=        the mercs with a page, in batches

import { env } from "@renown/env/web";
import {
	BOARD_GATE_KEEP_MS,
	BOARD_PICKS_PATH,
	type BoardPicksAnswer,
	LEVEL_PICKS_PATH,
	MERC_PAGES_MAX,
	MERC_PAGES_PATH,
	NO_LEVEL_PICKS,
	parseBoardPicks,
	parseLevelPicks,
	parseMercPages,
	type TimerTrack,
} from "@renown/game-data";
import { useCallback, useSyncExternalStore } from "react";

import { parseMapTotalsBoard } from "./run-stats-parse";
import { type SharedRead, sharedRead } from "./shared-answer";
import { parseTimerIndex } from "./timer-parse";

/** Every map's run totals: the maps with runs. */
export const mapsRead = sharedRead(
	"/api/renown/stats/maps",
	parseMapTotalsBoard,
	null
);

/** Every timed board with its record: the missions with a time. */
export const indexRead = sharedRead("/api/renown/timer", parseTimerIndex, null);

/** The level boards with rows. */
export const levelPicksRead = sharedRead(
	LEVEL_PICKS_PATH,
	parseLevelPicks,
	NO_LEVEL_PICKS
);

const NO_BOARD_PICKS: BoardPicksAnswer = { boards: [] };
const boardPicksReads = new Map<string, SharedRead<BoardPicksAnswer>>();

/** The squad sizes and periods of one mission track that hold a time: all
 *  time, the running season and, for an old link, one earlier season. */
export function boardPicksRead(
	missionId: string,
	track: TimerTrack,
	pastSeason: string | null = null
): SharedRead<BoardPicksAnswer> {
	const query = new URLSearchParams({ missionId, track });
	if (pastSeason) {
		query.set("period", pastSeason);
	}
	const path = `${BOARD_PICKS_PATH}?${query}`;
	let read = boardPicksReads.get(path);
	if (!read) {
		read = sharedRead(path, parseBoardPicks, NO_BOARD_PICKS);
		boardPicksReads.set(path, read);
	}
	return read;
}

// The mercs with a page: asked in batches, each merc once per 30 seconds,
// so a board of fifty names asks once.

type KnownMercs = ReadonlyMap<string, { at: number; open: boolean }>;
const NO_MERCS: KnownMercs = new Map();
/** Replaced as a whole on every answer, never changed in place: the React
 *  Compiler keeps what a hook made from it until the map itself is another. */
let mercs = NO_MERCS;
const waiting = new Set<string>();
const listeners = new Set<() => void>();
let batch: ReturnType<typeof setTimeout> | null = null;

function publish(next: KnownMercs) {
	mercs = next;
	for (const listener of listeners) {
		listener();
	}
}

function askWaiting() {
	batch = null;
	const ids = [...waiting];
	waiting.clear();
	for (let at = 0; at < ids.length; at += MERC_PAGES_MAX) {
		const chunk = ids.slice(at, at + MERC_PAGES_MAX);
		const url = new URL(MERC_PAGES_PATH, env.NEXT_PUBLIC_SERVER_URL);
		url.searchParams.set("ids", chunk.join(","));
		fetch(url, { credentials: "omit" })
			.then((response) => (response.ok ? response.json() : Promise.reject()))
			.then((body: unknown) => {
				const open = new Set(parseMercPages(body).mercs);
				const at = Date.now();
				publish(
					new Map([
						...mercs,
						...chunk.map((id) => [id, { at, open: open.has(id) }] as const),
					])
				);
			})
			.catch(() => {
				// No answer: these mercs stay unknown, and so unlinked.
			});
	}
}

function want(ids: readonly string[]) {
	const now = Date.now();
	for (const id of ids) {
		const known = mercs.get(id);
		if (!known || now - known.at >= BOARD_GATE_KEEP_MS) {
			waiting.add(id);
		}
	}
	if (waiting.size > 0 && batch === null) {
		batch = setTimeout(askWaiting, 0);
	}
}

/** What is known of the mercs' pages; these ones are asked for. */
function useKnownMercs(ids: readonly string[]): KnownMercs {
	const key = ids.join(",");
	const watch = useCallback(
		(listener: () => void) => {
			listeners.add(listener);
			want(key ? key.split(",") : []);
			return () => {
				listeners.delete(listener);
			};
		},
		[key]
	);
	return useSyncExternalStore(
		watch,
		() => mercs,
		() => NO_MERCS
	);
}

/** Which of these mercs have a records page; unknown ones count as not. */
export function useMercPages(ids: readonly string[]): ReadonlySet<string> {
	const known = useKnownMercs(ids);
	return new Set(ids.filter((id) => known.get(id)?.open === true));
}

/** True once this merc is known to have no records page. */
export function useMercPageMissing(id: string | null): boolean {
	const known = useKnownMercs(id ? [id] : []);
	return id !== null && known.get(id)?.open === false;
}

/** Forgets every answer (tests). */
export function forgetBoardEntities(): void {
	for (const read of [mapsRead, indexRead, levelPicksRead]) {
		read.forget();
	}
	boardPicksReads.clear();
	mercs = NO_MERCS;
	waiting.clear();
}
