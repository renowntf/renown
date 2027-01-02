"use client";

// "Load again", for the lists of the open screen: the key under them, or a
// pull down at the top on a phone (lib/touch-watch.ts). Every answer on the
// screen that listens here is asked for once more.

import { useEffect, useRef } from "react";

const LOAD_AGAIN = "renown:load-again";

/** Asks for everything on the screen again. */
export function loadAgain(): void {
	window.dispatchEvent(new Event(LOAD_AGAIN));
}

/** Runs `again` when the visitor asks for the screen's lists once more. */
export function useLoadAgain(again: () => void): void {
	const now = useRef(again);
	now.current = again;
	useEffect(() => {
		const run = () => now.current();
		window.addEventListener(LOAD_AGAIN, run);
		return () => window.removeEventListener(LOAD_AGAIN, run);
	}, []);
}
