"use client";

// The public watch page's data (game-data live-watch.ts): the running public
// matches, and one of them as the live board draws it. Both are asked for
// once and again when the API says the list changed (`watch.list` on the
// public topic `watch`), plus a slow ask for the list and for the scoreboard
// numbers of the one match on screen. The radar itself comes by push
// (use-live-radar).

import { env } from "@renown/env/web";
import {
	type LiveMatch,
	parseWatchList,
	WATCH_LIST_EVENT,
	WATCH_LIST_PATH,
	WATCH_LIST_TOPIC,
	type WatchListAnswer,
	watchMatchApiPath,
} from "@renown/game-data";
import { useContext, useEffect, useState } from "react";

import { limited } from "@/lib/request-limit";

import { answersInOrder } from "./answers-in-order";
import { followStream } from "./chat/event-stream";
import { parseLiveMatch, SETUP_POLL_MS } from "./use-live-match";
import { WatchSeed } from "./watch-seed";

/** The numbers of the match on screen move every few seconds. */
const MATCH_POLL_MS = 10_000;
/** A game server that crashed says no change, so the list is asked for anyway
 * while the page is in view. */
export const LIST_POLL_MS = 60_000;
/** A match's timer in the list runs on until the next answer is due, a moment
 * more for a slow one. */
export const LIST_CLOCK_REACH_MS = LIST_POLL_MS + 15_000;

async function readJson(path: string, signal: AbortSignal): Promise<unknown> {
	const response = await fetch(new URL(path, env.NEXT_PUBLIC_SERVER_URL), {
		cache: "no-store",
		signal: limited(signal),
	});
	if (!response.ok) {
		throw new Error(`HTTP ${response.status}`);
	}
	return await response.json();
}

/** Calls `refresh` whenever the public list changed, and when a change may
 * have been missed: before the tab's first stream opened, or on a reset. */
function followListChanges(
	refresh: (serverId: string | null) => void
): () => void {
	return followStream({
		onEvent(event) {
			if (event.type !== WATCH_LIST_EVENT) {
				return;
			}
			const data = event.data as { serverId?: unknown } | null;
			refresh(typeof data?.serverId === "string" ? data.serverId : null);
		},
		onReady() {
			refresh(null);
		},
		onReset() {
			refresh(null);
		},
		topics: [WATCH_LIST_TOPIC],
	});
}

/**
 * Calls `ask` now, soon after the list changed, every LIST_POLL_MS and when
 * the page comes back into view, never while it is hidden. One timer waits
 * for all of them.
 */
export function keepListFresh(
	ask: () => void,
	follow: (changed: () => void) => () => void = followListChanges
): () => void {
	let timer: number | undefined;
	function wait(ms: number) {
		window.clearTimeout(timer);
		timer = window.setTimeout(turn, ms);
	}
	function turn() {
		if (document.visibilityState === "hidden") {
			window.clearTimeout(timer);
			return;
		}
		ask();
		wait(LIST_POLL_MS);
	}
	turn();
	// Several changes at once (a wave ends on two servers) ask once.
	const stop = follow(() => wait(400 + Math.random() * 1600));
	document.addEventListener("visibilitychange", turn);
	return () => {
		window.clearTimeout(timer);
		stop();
		document.removeEventListener("visibilitychange", turn);
	};
}

/** Asks for the list and shows each answer, never an older one after a newer
 * one. `failed` hears of an ask that got none. */
export function watchListAsker(
	show: (list: WatchListAnswer) => void,
	signal: AbortSignal,
	failed: () => void = () => undefined
): () => Promise<void> {
	const nextAnswer = answersInOrder();
	return async () => {
		const isNews = nextAnswer();
		try {
			const next = parseWatchList(await readJson(WATCH_LIST_PATH, signal));
			if (next && isNews()) {
				show(next);
			}
		} catch {
			// Kept: the last list stays until the next answer.
			if (!signal.aborted) {
				failed();
			}
		}
	};
}

/**
 * The running public matches and the last finished ones. Null until the
 * first answer, unless the page came with one (watch-seed.tsx); a failed ask
 * keeps what was shown.
 */
export function useWatchList(enabled = true): WatchListAnswer | null {
	return useWatchListState(enabled).list;
}

/** The same, and whether an ask failed: with no list, there is none to show. */
export function useWatchListState(enabled = true): {
	failed: boolean;
	list: WatchListAnswer | null;
} {
	const seed = useContext(WatchSeed);
	const [answer, setAnswer] = useState<WatchListAnswer | null>(seed);
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		if (!enabled) {
			return;
		}
		const controller = new AbortController();
		const refresh = watchListAsker(setAnswer, controller.signal, () =>
			setFailed(true)
		);
		const stop = keepListFresh(() => void refresh());
		return () => {
			controller.abort();
			stop();
		};
	}, [enabled]);
	return { failed, list: enabled ? answer : null };
}

export type WatchedMatch =
	| { state: "loading" }
	| { state: "gone" }
	/** No answer yet, and the last ask failed. It asks again. */
	| { state: "failed" }
	| { match: LiveMatch; state: "live" };

/** Asks for one public match over and over, and at once when it changed. It
 * shows each answer, never an older one after a newer one. */
export function followWatchMatch(
	serverId: string,
	show: (watched: WatchedMatch) => void,
	follow = followListChanges
): () => void {
	const controller = new AbortController();
	const nextAnswer = answersInOrder();
	let timer: number | undefined;
	// Between waves, who is ready and the countdown move every second.
	let delay = MATCH_POLL_MS;
	let answered = false;
	async function refresh() {
		window.clearTimeout(timer);
		if (document.visibilityState !== "hidden") {
			const isNews = nextAnswer();
			try {
				const match = parseLiveMatch(
					await readJson(watchMatchApiPath(serverId), controller.signal)
				);
				if (isNews()) {
					delay = match?.phase === "setup" ? SETUP_POLL_MS : MATCH_POLL_MS;
					answered = true;
					show(match ? { match, state: "live" } : { state: "gone" });
				}
			} catch (error) {
				// The page is gone. The error's name does not tell: a browser can
				// say AbortError for the time limit too.
				if (controller.signal.aborted) {
					return;
				}
				// Refused (a bad address): no such match. Anything else is
				// asked again on the next turn, and what was shown stays.
				if (error instanceof Error && error.message.startsWith("HTTP 4")) {
					if (isNews()) {
						answered = true;
						show({ state: "gone" });
					}
				} else if (!answered) {
					show({ state: "failed" });
				}
			}
		}
		// Two asks at once leave one timer, not two.
		window.clearTimeout(timer);
		timer = window.setTimeout(refresh, delay);
	}
	void refresh();
	const stop = follow((changed) => {
		if (changed === null || changed === serverId) {
			void refresh();
		}
	});
	document.addEventListener("visibilitychange", refresh);
	return () => {
		controller.abort();
		window.clearTimeout(timer);
		stop();
		document.removeEventListener("visibilitychange", refresh);
	};
}

/** One public match by its server, as the live board draws it. */
export function useWatchMatch(serverId: string | null): WatchedMatch {
	const [shown, setShown] = useState<{
		serverId: string;
		watched: WatchedMatch;
	} | null>(null);
	useEffect(() => {
		if (!serverId) {
			return;
		}
		return followWatchMatch(serverId, (watched) =>
			setShown({ serverId, watched })
		);
	}, [serverId]);
	return shown && shown.serverId === serverId
		? shown.watched
		: { state: "loading" };
}
