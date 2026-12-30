// Server code only: the per-board gate for the proxy, the sitemap, llms.txt,
// the app manifest and records-open.json (game-data board-kinds.ts). Each
// answer is kept 30 seconds, and a read under way is shared, so a burst of
// requests asks the API once, and the first row of a board opens its page
// within the keep, with no deploy. No answer (a slow or failing API) is not
// "closed": the last answer stands, it is asked again in 5 seconds, and with
// no answer ever a list names nothing, while the page of one run, merc or
// mission opens and says itself what it finds, never a wrong 404.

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
	mapHasProfile,
	missionHasTime,
	NO_BOARD_KINDS,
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
import { missionByTimerId } from "./share-data";

const TIMEOUT_MS = 2500;
/** How soon a path that gave no answer is asked again. */
const RETRY_MS = 5000;
const TOO_MANY_REQUESTS = 429;
const SERVER_ERROR = 500;
/** Most answers kept at once: a crawler walking every merc stays bounded. */
const MAX_KEPT = 500;

type Fetch = (input: URL, init: RequestInit) => Promise<Response>;

interface Kept {
	at: number;
	keepMs: number;
	/** The answer, the last one before a failed read, or undefined: none yet. */
	value: Promise<unknown>;
}

/** Each path's answer, or the read of it under way, and when it was asked. */
const kept = new Map<string, Kept>();

/** One read of the API, or null when it gave no answer: no address, no
 *  connection, too slow, too busy, an error of its own or a garbled body. */
async function readApi<T>(
	path: string,
	read: (status: number, body: unknown) => T,
	fetchApi: Fetch
): Promise<{ answer: T } | null> {
	const base = apiBase();
	if (!base) {
		return null;
	}
	try {
		const response = await fetchApi(new URL(path, base), {
			cache: "no-store",
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		const { status } = response;
		if (status === TOO_MANY_REQUESTS || status >= SERVER_ERROR) {
			return null;
		}
		const body: unknown = await response.json().catch(() => null);
		return response.ok && body === null ? null : { answer: read(status, body) };
	} catch {
		return null;
	}
}

/** Reads the API, or shares the last read of the same path while it is
 *  fresh, also one still under way. `read` turns the status and body into
 *  the answer. A read with no answer gives the last one there was, or
 *  undefined, and is asked again soon. */
function keptRead<T>(
	path: string,
	read: (status: number, body: unknown) => T,
	now: number,
	fetchApi: Fetch
): Promise<T | undefined> {
	const known = kept.get(path);
	if (known && now - known.at < known.keepMs) {
		return known.value as Promise<T | undefined>;
	}
	const entry: Kept = {
		at: now,
		keepMs: BOARD_GATE_KEEP_MS,
		value: readApi(path, read, fetchApi).then((got) => {
			if (got) {
				return got.answer;
			}
			entry.keepMs = RETRY_MS;
			return known?.value;
		}),
	};
	kept.delete(path);
	if (kept.size >= MAX_KEPT) {
		kept.delete(kept.keys().next().value as string);
	}
	kept.set(path, entry);
	return entry.value as Promise<T | undefined>;
}

/** As keptRead, for a page that must not wait: the last answer at once,
 *  however old, while a newer one is read behind it. Only a path with no
 *  answer yet is waited for. */
async function lastRead<T>(
	path: string,
	read: (status: number, body: unknown) => T,
	now: number,
	fetchApi: Fetch
): Promise<T | undefined> {
	const last = kept.get(path)?.value as Promise<T | undefined> | undefined;
	const next = keptRead(path, read, now, fetchApi);
	return (await last) ?? next;
}

const defaultFetch: Fetch = (input, init) => fetch(input, init);

/** The kinds as the API last said them; undefined: it never answered. */
function kindsRead(
	now: number,
	fetchApi: Fetch,
	reader: typeof keptRead = keptRead
): Promise<BoardKinds | undefined> {
	return reader(
		RECORDS_GATE_PATH,
		(status, body) => boardKindsFrom(status === 200 ? body : null),
		now,
		fetchApi
	);
}

/** One word per kind of board data, from the API. */
export async function boardKinds(
	now: number = Date.now(),
	fetchApi: Fetch = defaultFetch
): Promise<BoardKinds> {
	return (await kindsRead(now, fetchApi)) ?? boardKindsFrom(null);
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
function mapsRead(
	now: number,
	fetchApi: Fetch
): Promise<MapTotalsBoard | null | undefined> {
	return lastRead(
		"/api/renown/stats/maps",
		(status, body) => (status === 200 ? parseMapTotalsBoard(body) : null),
		now,
		fetchApi
	);
}

function timerRead(
	now: number,
	fetchApi: Fetch,
	reader: typeof keptRead = keptRead
): Promise<TimerIndex | null | undefined> {
	return reader(
		"/api/renown/timer",
		(status, body) => (status === 200 ? parseTimerIndex(body) : null),
		now,
		fetchApi
	);
}

/** Every timed board with its record (GET /api/renown/timer), or null. */
export async function timerIndex(
	now: number = Date.now(),
	fetchApi: Fetch = defaultFetch
): Promise<TimerIndex | null> {
	return (await timerRead(now, fetchApi)) ?? null;
}

/** The hub's three reads for its first HTML, each the last answer at once
 *  (lastRead): the browser asks for all of them again. */
export function hubReads(
	now: number = Date.now(),
	fetchApi: Fetch = defaultFetch
) {
	return {
		index: timerRead(now, fetchApi, lastRead),
		kinds: kindsRead(now, fetchApi, lastRead),
		maps: mapsRead(now, fetchApi),
	};
}

/** Whether the thing a page stands for is there: the map a mission to play
 *  (game data, no read), the mission a time, the merc a timed run or stats,
 *  the run itself. With no answer it may be there, so the page opens. */
function entityOpen(
	place: BoardPlace,
	now: number,
	fetchApi: Fetch
): Promise<boolean> {
	const id = place.entity ?? "";
	const ok = async (
		path: string,
		test: (status: number, body: unknown) => boolean
	) => (await keptRead(path, test, now, fetchApi)) ?? true;
	switch (place.page) {
		case "recordsMap":
			return Promise.resolve(mapHasProfile(id));
		case "recordsMission":
			return timerRead(now, fetchApi).then((index) =>
				index === undefined
					? missionByTimerId(id) !== null
					: missionHasTime(index, id)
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
 *  page of one thing, that thing has rows too. The page of one thing is not
 *  shut by an API that gave no answer. A page that is open with every kind
 *  empty (the hub, the maps, a merc) does not wait for the kinds. */
export async function boardPlaceOpen(
	place: BoardPlace,
	now: number = Date.now(),
	fetchApi: Fetch = defaultFetch
): Promise<boolean> {
	const one = isEntityPage(place.page);
	if (!pageOpen(place.page, NO_BOARD_KINDS)) {
		const kinds = await kindsRead(now, fetchApi);
		if (!pageOpen(place.page, kinds ?? NO_BOARD_KINDS) && (kinds || !one)) {
			return false;
		}
	}
	return one ? entityOpen(place, now, fetchApi) : true;
}

/** Forgets every kept answer (tests). */
export function forgetRecordsGate(): void {
	kept.clear();
}

/** The kinds and the missions with times, read once,
 *  with the mercs a list is about to name (they come from the timed boards). */
export async function boardsKnown(
	mercs: Iterable<string> = [],
	now: number = Date.now(),
	fetchApi: Fetch = defaultFetch
): Promise<BoardsKnown> {
	const [kinds, index] = await Promise.all([
		boardKinds(now, fetchApi),
		timerIndex(now, fetchApi),
	]);
	return { index, kinds, levels: null, mercs: new Set(mercs) };
}
