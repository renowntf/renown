"use client";

// The board picker on Stats > Leaderboards. On the fixed screen it is one
// row beside the search (styles/stats-screen.css), and eight boards do not
// always fit in it: the row then scrolls sideways. This hook tells the row
// which of its ends hide more boards, so it can fade there, lets the mouse
// wheel move it, and keeps the open board in view.

import { useEffect, useRef, useState } from "react";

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
const FADE = 44;

function onFixedScreen(): boolean {
	return (
		typeof window.matchMedia === "function" &&
		window.matchMedia(FIXED_SCREEN).matches
	);
}

/** Says which ends of the row hide more: start, end, both, or neither. */
function markEnds(row: HTMLElement) {
	const start = row.scrollLeft > 1;
	const end = row.scrollLeft + row.clientWidth < row.scrollWidth - 1;
	let more = "";
	if (start && end) {
		more = "both";
	} else if (start) {
		more = "start";
	} else if (end) {
		more = "end";
	}
	if (more) {
		row.setAttribute("data-more", more);
	} else {
		row.removeAttribute("data-more");
	}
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
		const mark = () => markEnds(row);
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
		mark();
		row.addEventListener("scroll", mark, { passive: true });
		row.addEventListener("wheel", onWheel, { passive: false });
		window.addEventListener("resize", mark);
		// The level boards join the row once their list is read, and the row
		// itself changes width with the panel: mark again each time.
		const grown =
			typeof MutationObserver === "function"
				? new MutationObserver(mark)
				: null;
		grown?.observe(row, { childList: true, subtree: true });
		const sized =
			typeof ResizeObserver === "function" ? new ResizeObserver(mark) : null;
		sized?.observe(row);
		// The fonts can land after the row was measured.
		let live = true;
		if (document.fonts) {
			document.fonts.ready.then(() => {
				if (live) {
					mark();
				}
			});
		}
		return () => {
			live = false;
			row.removeEventListener("scroll", mark);
			row.removeEventListener("wheel", onWheel);
			window.removeEventListener("resize", mark);
			grown?.disconnect();
			sized?.disconnect();
		};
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
