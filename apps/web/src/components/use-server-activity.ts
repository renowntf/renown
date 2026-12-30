"use client";

// The live server list for the portal: fetched at once, again whenever a
// game server's heartbeat changes what the list shows (pushed on the topic
// `live-counts`, live-servers-key.ts) and whenever the tab comes back into
// view, so the Play button never points at a stale server. A slow poll stays
// for what the push leaves out (private servers) and a stream that is down.
// A request that fails at the network level marks the API as down. One without
// an answer in time (lib/request-limit.ts) does not: the next one asks again.

import { env } from "@renown/env/web";
import {
	LIVE_COUNTS_EVENT,
	type PortalSnapshot,
	parseLiveCounts,
} from "@renown/game-data";
import { type Dispatch, type SetStateAction, useEffect } from "react";

import { limited } from "@/lib/request-limit";

import { followStream } from "./chat/event-stream";
import { liveServersChanged, liveServersKey } from "./live-servers-key";
import type { ActivityStatus } from "./playlist-data";
import { onPresenceChange } from "./presence-push";

/** The poll under the push (#42): was every 30 seconds. */
const ACTIVITY_EVERY_MS = 120_000;

interface ServerActivityOptions {
	networkUp: boolean;
	setActivityStatus: Dispatch<SetStateAction<ActivityStatus>>;
	setApiDown: Dispatch<SetStateAction<boolean>>;
	setSnapshot: Dispatch<SetStateAction<PortalSnapshot>>;
}

/** Drops the server list: the one from before may name servers that are gone. */
function withoutServers(current: PortalSnapshot): PortalSnapshot {
	return current.activity.length > 0 ? { ...current, activity: [] } : current;
}

/**
 * Asks for the server list, one ask at a time and never while the page is
 * hidden. A failed one keeps the list on screen, unless there is no
 * connection at all. `signal` ends it with the page.
 */
export function serverListAsker(
	{
		setActivityStatus,
		setApiDown,
		setSnapshot,
	}: Omit<ServerActivityOptions, "networkUp">,
	signal: AbortSignal
): () => Promise<void> {
	let pending = false;
	return async () => {
		// The tab coming back fires both focus and visibilitychange.
		if (document.visibilityState === "hidden" || pending) {
			return;
		}
		pending = true;
		try {
			const response = await fetch(
				new URL("/api/renown/activity", env.NEXT_PUBLIC_SERVER_URL),
				{ cache: "no-store", signal: limited(signal) }
			);
			setApiDown(false);
			if (!response.ok) {
				throw new Error(`activity ${response.status}`);
			}
			const activity = (await response.json()) as {
				servers?: PortalSnapshot["activity"];
			};
			if (Array.isArray(activity.servers)) {
				const servers = activity.servers;
				setSnapshot((current) => ({ ...current, activity: servers }));
				setActivityStatus("ready");
			}
		} catch (error) {
			// The page is gone. The error's name does not tell: a browser can
			// say AbortError for the time limit too.
			if (signal.aborted) {
				return;
			}
			if (error instanceof TypeError) {
				setApiDown(true);
				setSnapshot(withoutServers);
				setActivityStatus("offline");
				return;
			}
			setActivityStatus((status) => (status === "ready" ? status : "error"));
		} finally {
			pending = false;
		}
	};
}

export function useServerActivity({
	networkUp,
	setActivityStatus,
	setApiDown,
	setSnapshot,
}: ServerActivityOptions) {
	useEffect(() => {
		if (!networkUp) {
			setSnapshot(withoutServers);
			setActivityStatus("offline");
			return;
		}
		setActivityStatus((status) => (status === "offline" ? "loading" : status));
		const controller = new AbortController();
		const refreshActivity = serverListAsker(
			{ setActivityStatus, setApiDown, setSnapshot },
			controller.signal
		);
		void refreshActivity();
		const interval = window.setInterval(refreshActivity, ACTIVITY_EVERY_MS);
		// A game server came or went, changed map, or a merc joined or left.
		let shownKey: string | null = null;
		const unfollow = followStream({
			onEvent(event) {
				const counts =
					event.type === LIVE_COUNTS_EVENT ? parseLiveCounts(event.data) : null;
				if (!counts) {
					return;
				}
				const key = liveServersKey(counts);
				const changed = liveServersChanged(shownKey, key);
				shownKey = key;
				if (changed) {
					void refreshActivity();
				}
			},
			// The stream could not resume: a push may be lost, ask again.
			onReset: () => void refreshActivity(),
			topics: ["live-counts"],
		});
		document.addEventListener("visibilitychange", refreshActivity);
		// Back from TF2: a click on the browser fires focus, not always a
		// visibility change.
		window.addEventListener("focus", refreshActivity);
		// The merc joined or left a server (presence-push.ts).
		const stopPresence = onPresenceChange(() => void refreshActivity());
		return () => {
			controller.abort();
			window.clearInterval(interval);
			unfollow();
			document.removeEventListener("visibilitychange", refreshActivity);
			window.removeEventListener("focus", refreshActivity);
			stopPresence();
		};
	}, [networkUp, setActivityStatus, setApiDown, setSnapshot]);
}
