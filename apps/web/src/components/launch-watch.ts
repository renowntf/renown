"use client";

// A few minutes after Play, Join or Rejoin opens TF2 (launch.ts), the site
// looks for the merc's match every few seconds (use-live-match.ts), so the
// Play page shows it as soon as the game server names them.

import { useEffect, useState } from "react";

import { type Launch, LAUNCH_EVENT } from "./launch";
import { LAUNCH_WATCH_MS } from "./use-live-match";

/** True from a launch until LAUNCH_WATCH_MS later. A preview opens nothing. */
export function useLaunchWatch(): boolean {
	const [launchedAt, setLaunchedAt] = useState<number | null>(null);
	useEffect(() => {
		function onLaunch(event: Event) {
			if (!(event as CustomEvent<Launch>).detail?.preview) {
				setLaunchedAt(Date.now());
			}
		}
		window.addEventListener(LAUNCH_EVENT, onLaunch);
		return () => window.removeEventListener(LAUNCH_EVENT, onLaunch);
	}, []);
	useEffect(() => {
		if (launchedAt === null) {
			return;
		}
		const timer = window.setTimeout(() => setLaunchedAt(null), LAUNCH_WATCH_MS);
		return () => window.clearTimeout(timer);
	}, [launchedAt]);
	return launchedAt !== null;
}
