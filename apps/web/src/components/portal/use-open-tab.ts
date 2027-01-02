"use client";

// Keeps the open tab of a scrolling tab row or column in view, whichever way
// it was opened: also when the row gets a tab, its font or its width only
// after the first paint. Only the row moves, never the page; on a phone it
// slides there with the mark on the tab (lib/tab-mark.ts). The cut edge
// fades by itself (lib/scroll-fade.ts).

import {
	type Dispatch,
	type SetStateAction,
	useEffect,
	useRef,
	useState,
} from "react";

import { rowScroll } from "@/lib/slide";
import { SLIDES } from "@/lib/tab-mark";

const OPEN = '[aria-selected="true"], [aria-pressed="true"]';

type Row = HTMLElement | null;

/** The row, also one that comes later, as with its drawer, and the ref for
 * it. `value` names the open tab. */
export function useOpenRow(
	value: string
): [Row, Dispatch<SetStateAction<Row>>] {
	const [el, setRow] = useState<Row>(null);
	const placed = useRef(false);
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs on every tab change
	useEffect(() => {
		if (!el) {
			return;
		}
		const smooth = placed.current && window.matchMedia(SLIDES).matches;
		placed.current = true;
		// Asked for the same place twice, a row on its way would start over.
		let aim = -1;
		const show = () => {
			const here = el.querySelector<HTMLElement>(OPEN);
			if (!here) {
				return;
			}
			const tab = here.getBoundingClientRect();
			const box = el.getBoundingClientRect();
			if (el.scrollWidth > el.clientWidth) {
				const left = rowScroll(
					{ left: el.scrollLeft + tab.left - box.left, width: tab.width },
					el
				);
				if (Math.abs(left - aim) > 1) {
					aim = left;
					el.scrollTo({ behavior: smooth ? "smooth" : "auto", left });
				}
			}
			// A column moves only for a tab that is cut off: a tab you just
			// clicked stays under the mouse.
			if (tab.top < box.top || tab.bottom > box.bottom) {
				const middle = (el.clientHeight - tab.height) / 2;
				el.scrollTo({ top: el.scrollTop + tab.top - box.top - middle });
			}
		};
		const sizes = new ResizeObserver(show);
		const watch = () => {
			sizes.disconnect();
			sizes.observe(el);
			for (const tab of el.children) {
				sizes.observe(tab);
			}
			show();
		};
		watch();
		// A tab that joins late moves the open one along the row.
		const tabs = new MutationObserver(watch);
		tabs.observe(el, { childList: true });
		return () => {
			tabs.disconnect();
			sizes.disconnect();
		};
	}, [el, value]);
	return [el, setRow];
}

/** The ref alone. */
export const useOpenTab = (value: string) => useOpenRow(value)[1];
