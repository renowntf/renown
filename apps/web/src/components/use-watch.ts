"use client";

// The public watch page's data (game-data live-watch.ts): the running public
// matches, and one of them as the live board draws it. Both are asked for
// once and again only when the API says the list changed (`watch.list` on
// the public topic `watch`), plus a slow ask for the scoreboard numbers of
// the one match on screen. The radar itself comes by push (use-live-radar).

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

import { followStream } from "./chat/event-stream";
import { parseLiveMatch, SETUP_POLL_MS } from "./use-live-match";
import { WatchSeed } from "./watch-seed";

/** The numbers of the match on screen move every few seconds. */
const MATCH_POLL_MS = 10_000;

async function readJson(path: string, signal: AbortSignal): Promise<unknown> {
	const response = await fetch(new URL(path, env.NEXT_PUBLIC_SERVER_URL), {
		cache: "no-store",
		signal,
	});
	if (!response.ok) {
		throw new Error(`HTTP ${response.status}`);
	}
	return await response.json();
}

/** Calls `refresh` whenever the public list changed, and on a stream reset. */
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
		onReset() {
			refresh(null);
		},
		topics: [WATCH_LIST_TOPIC],
	});
}

/**
 * The running public matches and the last finished ones. Null until the
 * first answer, unless the page came with one (watch-seed.tsx); a failed ask
 * keeps what was shown.
 */
export function useWatchList(enabled = true): WatchListAnswer | null {
	const seed = useContext(WatchSeed);
	const [answer, setAnswer] = useState<WatchListAnswer | null>(seed);
	useEffect(() => {
		if (!enabled) {
			return;
		}
		const controller = new AbortController();
		let timer: number | undefined;
		async function refresh() {
			try {
				const next = parseWatchList(
					await readJson(WATCH_LIST_PATH, controller.signal)
				);
				if (next) {
					setAnswer(next);
				}
			} catch {
				// Kept: the last list stays until the next change.
			}
		}
		void refresh();
		// Several changes at once (a wave ends on two servers) ask once.
		const stop = followListChanges(() => {
			window.clearTimeout(timer);
			timer = window.setTimeout(refresh, 400 + Math.random() * 1600);
		});
		return () => {
			controller.abort();
			window.clearTimeout(timer);
			stop();
		};
	}, [enabled]);
	return enabled ? answer : null;
}

export type WatchedMatch =
	| { state: "loading" }
	| { state: "gone" }
	| { match: LiveMatch; state: "live" };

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
		const controller = new AbortController();
		let timer: number | undefined;
		// Between waves, who is ready and the countdown move every second.
		let delay = MATCH_POLL_MS;
		async function refresh() {
			window.clearTimeout(timer);
			if (document.visibilityState !== "hidden") {
				try {
					const match = parseLiveMatch(
						await readJson(watchMatchApiPath(serverId ?? ""), controller.signal)
					);
					delay = match?.phase === "setup" ? SETUP_POLL_MS : MATCH_POLL_MS;
					setShown({
						serverId: serverId ?? "",
						watched: match ? { match, state: "live" } : { state: "gone" },
					});
				} catch (error) {
					if (error instanceof Error && error.name === "AbortError") {
						return;
					}
					// Refused (a bad address): no such match. Anything else is
					// asked again on the next turn.
					if (error instanceof Error && error.message.startsWith("HTTP 4")) {
						setShown({ serverId: serverId ?? "", watched: { state: "gone" } });
					}
				}
			}
			timer = window.setTimeout(refresh, delay);
		}
		void refresh();
		const stop = followListChanges((changed) => {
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
	}, [serverId]);
	return shown && shown.serverId === serverId
		? shown.watched
		: { state: "loading" };
}
