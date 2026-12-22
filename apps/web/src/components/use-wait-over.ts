"use client";

// How long a page holds a place for a block that is on its way: a skeleton
// shows from the first paint, and is dropped after this time when the API
// has not answered, so no place stays empty for good.

import { useEffect, useState } from "react";

const HOLD_MS = 4000;

/** True once the wait has taken too long; false on the server and at first. */
export function useWaitOver(): boolean {
	const [over, setOver] = useState(false);
	useEffect(() => {
		const timer = window.setTimeout(() => setOver(true), HOLD_MS);
		return () => window.clearTimeout(timer);
	}, []);
	return over;
}
