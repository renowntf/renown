"use client";

// When cosmetics may move: only on screen, and never for a visitor who asked
// their system for less motion or turned on low performance mode (they get a
// still frame instead).

import {
	type RefObject,
	useEffect,
	useState,
	useSyncExternalStore,
} from "react";

import { subscribeLowPerf } from "@/lib/low-perf/store";
import {
	prefersReducedMotion,
	REDUCED_MOTION_QUERY,
} from "@/lib/reduced-motion";

function subscribeReduced(listener: () => void): () => void {
	if (typeof window === "undefined" || !window.matchMedia) {
		return () => undefined;
	}
	const query = window.matchMedia(REDUCED_MOTION_QUERY);
	query.addEventListener("change", listener);
	const stopLowPerf = subscribeLowPerf(listener);
	return () => {
		query.removeEventListener("change", listener);
		stopLowPerf();
	};
}

/** True when the visitor prefers reduced motion or low performance mode is
 * on. */
export function useReducedMotion(): boolean {
	// The server draws the still frame; the browser decides after hydration.
	return useSyncExternalStore(
		subscribeReduced,
		prefersReducedMotion,
		() => true
	);
}

/** True while the element is on screen (or near it). */
export function useInView(
	ref: RefObject<Element | null>,
	enabled = true
): boolean {
	const [inView, setInView] = useState(false);
	useEffect(() => {
		const element = ref.current;
		if (!(enabled && element)) {
			return;
		}
		if (typeof IntersectionObserver === "undefined") {
			setInView(true);
			return;
		}
		const observer = new IntersectionObserver(
			(entries) => {
				const entry = entries[entries.length - 1];
				if (entry) {
					setInView(entry.isIntersecting);
				}
			},
			{ rootMargin: "80px" }
		);
		observer.observe(element);
		return () => observer.disconnect();
	}, [ref, enabled]);
	return enabled && inView;
}
