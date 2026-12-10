// Server code only: the per-board gate for the proxy, the sitemap, llms.txt,
// the app manifest and records-open.json (game-data board-kinds.ts). Each
// answer is kept 30 seconds, and a read under way is shared, so a burst of
// requests asks the API once; any failure counts as closed, and the first
// row of a board opens its page within the keep, with no deploy.

import {
	BOARD_GATE_KEEP_MS,
	type BoardKinds,
	type BoardPageId,
	type BoardPlace,
	type BoardsKnown,
	boardKindsFrom,
	isEntityPage,
	type MapTotalsBoard,
	MERC_PAGES_PATH,
	mapHasRuns,
	missionHasTime,
	pageOpen,
	parseMercPages,
	RECORDS_GATE_PATH,
	RUN_ID_PATTERN,
	STEAM_ID_PATTERN,
	type TimerIndex,
} from "@renown/game-data";

import { parseMapTotalsBoard } from "@/components/run-stats-parse";
import { parseTimerIndex } from "@/components/timer-parse";

import { apiBase } from "./server-api";

const TIMEOUT_MS = 2500;
/** Most answers kept at once: a crawler walking every merc stays bounded. */
const MAX_KEPT = 500;

type Fetch = (input: URL, init: RequestInit) => Promise<Response>;

/** Each path's answer, or the read of it under way, and when it was asked. */
const kept = new Map<string, { at: number; value: Promise<unknown> }>();

/** One read of the API; any failure answers `fallback`. */
async function readApi<T>(
	path: string,
	read: (status: number, body: unknown) => T,
	fallback: T,
	fetchApi: Fetch
): Promise<T> {
	const base = apiBase();
	if (!base) {
		return fallback;
	}
	try {
		const response = await fetchApi(new URL(path, base), {
			cache: "no-store",
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		return read(response.status, await response.json().catch(() => null));
	} catch {
		return fallback;
	}
}

/** Reads the API, or shares the last read of the same path while it is
 *  fresh, also one still under way. `read` turns the status and body into
 *  the answer; no answer at all is `fallback`. */
function keptRead<T>(
	path: string,
	read: (status: number, body: unknown) => T,
	fallback: T,
	now: number,
	fetchApi: Fetch
): Promise<T> {
	const known = kept.get(path);
	if (known && now - known.at < BOARD_GATE_KEEP_MS) {
		return known.value as Promise<T>;
	}
	const value = readApi(path, read, fallback, fetchApi);
	kept.delete(path);
	if (kept.size >= MAX_KEPT) {
		kept.delete(kept.keys().next().value as string);
	}
	kept.set(path, { at: now, value });
	return value;
}

const defaultFetch: Fetch = (input, init) => fetch(input, init);

/** One word per kind of board data, from the API. */
export function boardKinds(
	now: number = Date.now(),
	fetchApi: Fetch = defaultFetch
): Promise<BoardKinds> {
	return keptRead(
		RECORDS_GATE_PATH,
		(status, body) => boardKindsFrom(status === 200 ? body : null),
		boardKindsFrom(null),
		now,
		fetchApi
	);
}

/** Whether a board page (its kinds alone) is open now. */
export async function boardPageOpen(
	page: BoardPageId,
	now: number = Date.now(),
	fetchApi: Fetch = defaultFetch
): Promise<boolean> {
	return pageOpen(page, await boardKinds(now, fetchApi));
}

/** Every map's run totals (GET /api/renown/stats/maps), or null. */
export function mapsBoard(
	now: number = Date.now(),
	fetchApi: Fetch = defaultFetch
): Promise<MapTotalsBoard | null> {
	return keptRead(
		"/api/renown/stats/maps",
		(status, body) => (status === 200 ? parseMapTotalsBoard(body) : null),
		null,
		now,
		fetchApi
	);
}

/** Every timed board with its record (GET /api/renown/timer), or null. */
export function timerIndex(
	now: number = Date.now(),
	fetchApi: Fetch = defaultFetch
): Promise<TimerIndex | null> {
	return keptRead(
		"/api/renown/timer",
		(status, body) => (status === 200 ? parseTimerIndex(body) : null),
		null,
		now,
		fetchApi
	);
}

/** Whether the thing a page stands for has rows: the map a run, the mission
 *  a time, the merc a timed run or stats, the run itself. */
function entityOpen(
	place: BoardPlace,
	now: number,
	fetchApi: Fetch
): Promise<boolean> {
	const id = place.entity ?? "";
	const ok = (path: string, test: (status: number, body: unknown) => boolean) =>
		keptRead(path, test, false, now, fetchApi);
	switch (place.page) {
		case "recordsMap":
			return mapsBoard(now, fetchApi).then((board) => mapHasRuns(board, id));
		case "recordsMission":
			return timerIndex(now, fetchApi).then((index) =>
				missionHasTime(index, id)
			);
		case "recordsPlayer":
			return STEAM_ID_PATTERN.test(id)
				? ok(`${MERC_PAGES_PATH}?ids=${id}`, (status, body) =>
						status === 200 ? parseMercPages(body).mercs.includes(id) : false
					)
				: Promise.resolve(false);
		case "recordsRun":
			return RUN_ID_PATTERN.test(id)
				? ok(
						`/api/renown/timer/runs/${encodeURIComponent(id)}`,
						(status) => status === 200
					)
				: Promise.resolve(false);
		default:
			return Promise.resolve(true);
	}
}

/** Whether a board page answers now: one of its kinds has rows and, for a
 *  page of one thing, that thing has rows too. */
export async function boardPlaceOpen(
	place: BoardPlace,
	now: number = Date.now(),
	fetchApi: Fetch = defaultFetch
): Promise<boolean> {
	if (!(await boardPageOpen(place.page, now, fetchApi))) {
		return false;
	}
	return isEntityPage(place.page) ? entityOpen(place, now, fetchApi) : true;
}

/** Forgets every kept answer (tests). */
export function forgetRecordsGate(): void {
	kept.clear();
}

/** The kinds, the maps with runs and the missions with times, read once,
 *  with the mercs a list is about to name (they come from the timed boards). */
export async function boardsKnown(
	mercs: Iterable<string> = [],
	now: number = Date.now(),
	fetchApi: Fetch = defaultFetch
): Promise<BoardsKnown> {
	const [kinds, maps, index] = await Promise.all([
		boardKinds(now, fetchApi),
		mapsBoard(now, fetchApi),
		timerIndex(now, fetchApi),
	]);
	return { index, kinds, levels: null, maps, mercs: new Set(mercs) };
}
