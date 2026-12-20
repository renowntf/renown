"use client";

// The board picker on Stats > Leaderboards. On the fixed screen it is one
// row beside the search (styles/stats-screen.css), and eight boards do not
// always fit in it: the row then scrolls sideways, and its ends fade like
// every scroll area (lib/scroll-fade.ts). This hook lets the mouse wheel
// move it and keeps the open board in view.

import { useEffect, useRef, useState } from "react";

import { FADE_X } from "@/lib/scroll-fade";

/** The windows that get the fixed screen: the same line as stats-screen.css. */
const FIXED_SCREEN = "(min-width: 1000px) and (min-height: 620px)";

/** True while the window is big enough for the fixed screen. */
export function useFixedScreen(): boolean {
	const [fixed, setFixed] = useState(false);
	useEffect(() => {
		if (typeof window.matchMedia !== "function") {
			return;
		}
		const query = window.matchMedia(FIXED_SCREEN);
		const update = () => setFixed(query.matches);
		update();
		query.addEventListener("change", update);
		return () => query.removeEventListener("change", update);
	}, []);
	return fixed;
}

/** How far a wheel that counts in lines moves the row, per line. */
const WHEEL_LINE = 32;

/** The width of the fade at an end: the open board stays clear of it. */
const FADE = FADE_X;

function onFixedScreen(): boolean {
	return (
		typeof window.matchMedia === "function" &&
		window.matchMedia(FIXED_SCREEN).matches
	);
}

/**
 * The ref for the picker's row. `open` names the board that is open, or is
 * empty when none is (a search looks through every board).
 */
export function usePickRow(open: string) {
	const ref = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const row = ref.current;
		if (!row) {
			return;
		}
		const onWheel = (event: WheelEvent) => {
			// A stacked page keeps the wheel for itself, and so does a zoom.
			if (event.ctrlKey || !onFixedScreen()) {
				return;
			}
			if (
				Math.abs(event.deltaY) <= Math.abs(event.deltaX) ||
				row.scrollWidth - row.clientWidth <= 1
			) {
				return;
			}
			event.preventDefault();
			row.scrollLeft +=
				event.deltaMode === 0 ? event.deltaY : event.deltaY * WHEEL_LINE;
		};
		row.addEventListener("wheel", onWheel, { passive: false });
		return () => row.removeEventListener("wheel", onWheel);
	}, []);

	// The open board comes into view when it changes. Only the row moves,
	// never the page, and only on the fixed screen.
	useEffect(() => {
		const row = ref.current;
		if (!(row && open && onFixedScreen())) {
			return;
		}
		const tab = row.querySelector<HTMLElement>('[aria-selected="true"]');
		if (!tab) {
			return;
		}
		const frame = row.getBoundingClientRect();
		const box = tab.getBoundingClientRect();
		if (box.left < frame.left + FADE) {
			row.scrollLeft -= frame.left + FADE - box.left;
		} else if (box.right > frame.right - FADE) {
			row.scrollLeft += box.right - (frame.right - FADE);
		}
	}, [open]);

	return ref;
}
