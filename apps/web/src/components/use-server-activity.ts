"use client";

// The live server list for the portal: fetched at once, then every 30 seconds
// while the tab is visible and whenever it comes back into view, so the Play
// button never points at a stale server. A request that fails at the network
// level marks the API as down.

import { env } from "@renown/env/web";
import type { PortalSnapshot } from "@renown/game-data";
import { type Dispatch, type SetStateAction, useEffect } from "react";

import type { ActivityStatus } from "./playlist-data";
import { onPresenceChange } from "./presence-push";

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
		let pending = false;
		async function refreshActivity() {
			// The tab coming back fires both focus and visibilitychange.
			if (document.visibilityState === "hidden" || pending) {
				return;
			}
			pending = true;
			try {
				const response = await fetch(
					new URL("/api/renown/activity", env.NEXT_PUBLIC_SERVER_URL),
					{ cache: "no-store", signal: controller.signal }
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
				if (error instanceof Error && error.name === "AbortError") {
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
		}
		void refreshActivity();
		const interval = window.setInterval(refreshActivity, 30_000);
		document.addEventListener("visibilitychange", refreshActivity);
		// Back from TF2: a click on the browser fires focus, not always a
		// visibility change.
		window.addEventListener("focus", refreshActivity);
		// The merc joined or left a server (presence-push.ts).
		const stopPresence = onPresenceChange(() => void refreshActivity());
		return () => {
			controller.abort();
			window.clearInterval(interval);
			document.removeEventListener("visibilitychange", refreshActivity);
			window.removeEventListener("focus", refreshActivity);
			stopPresence();
		};
	}, [networkUp, setActivityStatus, setApiDown, setSnapshot]);
}
