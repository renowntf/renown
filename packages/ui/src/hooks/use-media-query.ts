"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Whether a CSS media query matches now, kept current as the window
 * changes. False on the server and during hydration, so the first paint
 * always matches the server's. */
export function useMediaQuery(query: string): boolean {
	const subscribe = useCallback(
		(onChange: () => void) => {
			const list = window.matchMedia(query);
			list.addEventListener("change", onChange);
			return () => list.removeEventListener("change", onChange);
		},
		[query]
	);
	return useSyncExternalStore(
		subscribe,
		() => window.matchMedia(query).matches,
		() => false
	);
}
