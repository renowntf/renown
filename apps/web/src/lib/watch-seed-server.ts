// Server code only. The public matches for the live page's first HTML
// (components/watch-seed.tsx). The page waits for them at most a moment: a
// slow or failed answer is null, and the browser asks as before.

import { parseWatchList, WATCH_LIST_PATH } from "@renown/game-data";

import { readApi } from "./server-api";

/** Asked for each page view, never kept: a kept list would first show the
 *  matches of whoever opened the page last. */
const SEED_OPTIONS = { revalidateSeconds: 0, timeoutMs: 600 };

export function readWatchSeed() {
	return readApi(WATCH_LIST_PATH, parseWatchList, SEED_OPTIONS);
}
