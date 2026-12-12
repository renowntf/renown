"use client";

import { useContext, useEffect, useState } from "react";

import { ServerNow } from "../playlist-data";

/** The time now, moved on every `everyMs`: countdowns that show minutes
 * need no faster tick. */
export function useNow(everyMs: number): number {
	// A screen drawn on the server starts at the time it was drawn, so the
	// browser's first pass matches the page; it moves on once mounted.
	const serverNow = useContext(ServerNow);
	const [now, setNow] = useState(() => serverNow ?? Date.now());
	useEffect(() => {
		setNow(Date.now());
		const timer = window.setInterval(() => setNow(Date.now()), everyMs);
		return () => window.clearInterval(timer);
	}, [everyMs]);
	return now;
}
