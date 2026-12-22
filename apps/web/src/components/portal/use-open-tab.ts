"use client";

// Keeps the open tab of a sideways scrolling tab row in view, whichever way
// it was opened: also when the row gets its tabs, its font or its width only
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
			if (!here || el.scrollWidth <= el.clientWidth) {
				return;
			}
			const offset =
				here.getBoundingClientRect().left - el.getBoundingClientRect().left;
			const left =
				el.scrollLeft + offset - (el.clientWidth - here.offsetWidth) / 2;
			el.scrollTo({ left: Math.max(0, left) });
		};
		show();
		const sizes = new ResizeObserver(show);
		sizes.observe(el);
		for (const tab of el.children) {
			sizes.observe(tab);
		}
		return () => sizes.disconnect();
	}, [value]);
	return row;
}
