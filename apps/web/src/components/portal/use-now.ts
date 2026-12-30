"use client";

import { useContext, useEffect, useState } from "react";

import { ServerNow } from "../playlist-data";
import { siteNow } from "../site-clock";

/** The API's time now (site-clock.ts), moved on every `everyMs`: countdowns
 * that show minutes need no faster tick. */
export function useNow(everyMs: number): number {
	// A screen drawn on the server starts at the time it was drawn, so the
	// browser's first pass matches the page; it moves on once mounted.
	const serverNow = useContext(ServerNow);
	const [now, setNow] = useState(() => serverNow ?? siteNow());
	useEffect(() => {
		setNow(siteNow());
		const timer = window.setInterval(() => setNow(siteNow()), everyMs);
		return () => window.clearInterval(timer);
	}, [everyMs]);
	return now;
}
