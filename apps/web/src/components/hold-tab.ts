"use client";

// Tab stays in a sheet that covers the page. A <dialog> and the phone's
// drawer do that by themselves; the site's own wide cards (the store's sheet,
// a robot's file, the showcase picker, the community fight's panel) use this.

import { type RefObject, useEffect } from "react";

const STOPS =
	"a[href], button, input, select, textarea, summary, [tabindex], [contenteditable='true']";

/**
 * Where Tab goes from the stop at `at` (-1: the sheet itself, or nothing) of
 * `count`, or null when the browser's own next stop is in the sheet. With no
 * stop at all it is -1: the focus stays where it is.
 */
export function nextTabStop(
	count: number,
	at: number,
	back: boolean
): number | null {
	if (count === 0) {
		return -1;
	}
	const last = count - 1;
	if (at === -1) {
		return back ? last : 0;
	}
	if (back) {
		return at === 0 ? last : null;
	}
	return at === last ? 0 : null;
}

function tabStops(sheet: HTMLElement): HTMLElement[] {
	return [...sheet.querySelectorAll<HTMLElement>(STOPS)].filter(
		(stop) =>
			stop.tabIndex >= 0 &&
			!stop.matches(":disabled") &&
			stop.getClientRects().length > 0
	);
}

/** Keeps Tab in `sheet` while `on`. A sheet opened over it has the focus, and
 * its own keys. */
export function useHoldTab(
	sheet: RefObject<HTMLElement | null>,
	on = true
): void {
	useEffect(() => {
		if (!on) {
			return;
		}
		function onKey(event: KeyboardEvent) {
			const root = sheet.current;
			const focused = document.activeElement;
			if (
				event.key !== "Tab" ||
				event.defaultPrevented ||
				!root ||
				!(focused === document.body || root.contains(focused))
			) {
				return;
			}
			const stops = tabStops(root);
			const next = nextTabStop(
				stops.length,
				stops.findIndex((stop) => stop === focused),
				event.shiftKey
			);
			if (next !== null) {
				event.preventDefault();
				stops[next]?.focus();
			}
		}
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [on, sheet]);
}
