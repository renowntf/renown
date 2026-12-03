"use client";

import { useEffect, useState } from "react";

/** The time now, moved on every `everyMs`: countdowns that show minutes
 * need no faster tick. */
export function useNow(everyMs: number): number {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = window.setInterval(() => setNow(Date.now()), everyMs);
		return () => window.clearInterval(timer);
	}, [everyMs]);
	return now;
}
