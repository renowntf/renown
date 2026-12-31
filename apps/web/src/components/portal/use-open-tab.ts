"use client";

// Keeps the open tab of a scrolling tab row or column in view, whichever way
// it was opened: also when the row gets a tab, its font or its width only
// after the first paint. Only the row moves, never the page. The cut edge
// fades by itself (lib/scroll-fade.ts).

import { useEffect, useRef } from "react";

/** The ref for the row. `value` names the open tab. */
export function useOpenTab(value: string) {
	const row = useRef<HTMLDivElement>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs on every tab change
	useEffect(() => {
		const el = row.current;
		if (!el) {
			return;
		}
		const show = () => {
			const here = el.querySelector<HTMLElement>('[aria-selected="true"]');
			if (!here) {
				return;
			}
			const tab = here.getBoundingClientRect();
			const box = el.getBoundingClientRect();
			if (el.scrollWidth > el.clientWidth) {
				const middle = (el.clientWidth - tab.width) / 2;
				el.scrollTo({ left: el.scrollLeft + tab.left - box.left - middle });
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
	}, [value]);
	return row;
}
