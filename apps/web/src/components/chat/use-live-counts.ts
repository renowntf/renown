"use client";

// The live counts (game-data live-counts.ts): how many mercs queue, play and
// have the chat open. Read once from GET /api/renown/live-counts, then kept
// current by the topic `live-counts` of the event stream. One copy per page,
// shared by the status strip and the chat panel.

import { env } from "@renown/env/web";
import {
	LIVE_COUNTS_EVENT,
	type LiveCounts,
	parseLiveCounts,
} from "@renown/game-data";
import { useEffect, useSyncExternalStore } from "react";

import { Store } from "@/lib/shared-store";

import { followStream } from "./event-stream";

const store = new Store<LiveCounts | null>(null);
let users = 0;
let stop: (() => void) | null = null;

async function load(signal: AbortSignal): Promise<void> {
	try {
		const response = await fetch(
			new URL("/api/renown/live-counts", env.NEXT_PUBLIC_SERVER_URL),
			{ cache: "no-store", signal }
		);
		const counts = response.ok
			? parseLiveCounts(await response.json().catch(() => null))
			: null;
		// A pushed change that came while this was on its way is newer.
		const shown = store.get();
		if (counts && !(shown && shown.at > counts.at)) {
			store.set(counts);
		}
	} catch {
		// Offline or aborted: the strip keeps what it showed.
	}
}

function start(): () => void {
	const controller = new AbortController();
	const unfollow = followStream({
		onEvent(event) {
			const counts =
				event.type === LIVE_COUNTS_EVENT ? parseLiveCounts(event.data) : null;
			if (counts) {
				store.set(counts);
			}
		},
		onReset: () => void load(controller.signal),
		topics: ["live-counts"],
	});
	void load(controller.signal);
	return () => {
		controller.abort();
		unfollow();
	};
}

/** The counts now, or null until the first answer. */
export function useLiveCounts(enabled: boolean): LiveCounts | null {
	useEffect(() => {
		if (!enabled) {
			return;
		}
		users += 1;
		stop ??= start();
		return () => {
			users -= 1;
			if (users === 0) {
				stop?.();
				stop = null;
			}
		};
	}, [enabled]);
	return useSyncExternalStore(store.subscribe, store.get, () => null);
}
