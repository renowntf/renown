"use client";

// How a new thing's "!" goes (new-marks.ts): the player opens or taps it,
// reaches it with the keyboard, or on a desktop rests the pointer on it a
// moment. One listener for the whole page reads the thing's id off
// data-new-id, which a thing wears only while it is new (newMarkProps).

import { useEffect } from "react";

import { markThingsSeen } from "./new-marks";

/** How long the mouse rests on a thing before it counts as seen. */
const REST_MS = 600;

/** The attribute a new thing wears, for the listener. Several ids, space
 * apart, for one thing filed under two names. */
export function newMarkProps(
	fresh: boolean,
	id: string
): { "data-new-id"?: string } {
	return fresh ? { "data-new-id": id } : {};
}

function hostOf(target: EventTarget | null): {
	el: Element;
	ids: string[];
} | null {
	if (!(target instanceof Element)) {
		return null;
	}
	const el = target.closest("[data-new-id]");
	const raw = el?.getAttribute("data-new-id");
	return el && raw ? { el, ids: raw.split(" ") } : null;
}

export function useSeenOnTouch() {
	useEffect(() => {
		let resting: { el: Element; timer: number } | null = null;
		const stop = () => {
			if (resting) {
				window.clearTimeout(resting.timer);
				resting = null;
			}
		};
		const onClick = (event: Event) => {
			const host = hostOf(event.target);
			if (host) {
				markThingsSeen(host.ids);
			}
		};
		// Only the keyboard's focus: a screen that moves focus by itself
		// should not take marks the player never saw.
		const onFocus = (event: FocusEvent) => {
			const host = hostOf(event.target);
			if (host && (event.target as Element).matches(":focus-visible")) {
				markThingsSeen(host.ids);
			}
		};
		const onOver = (event: PointerEvent) => {
			if (event.pointerType !== "mouse") {
				return;
			}
			const host = hostOf(event.target);
			if (host && host.el === resting?.el) {
				return;
			}
			stop();
			if (host) {
				resting = {
					el: host.el,
					timer: window.setTimeout(() => {
						resting = null;
						markThingsSeen(host.ids);
					}, REST_MS),
				};
			}
		};
		const onOut = (event: PointerEvent) => {
			if (resting && !resting.el.contains(event.relatedTarget as Node)) {
				stop();
			}
		};
		document.addEventListener("click", onClick, true);
		document.addEventListener("focusin", onFocus);
		document.addEventListener("pointerover", onOver);
		document.addEventListener("pointerout", onOut);
		return () => {
			stop();
			document.removeEventListener("click", onClick, true);
			document.removeEventListener("focusin", onFocus);
			document.removeEventListener("pointerover", onOver);
			document.removeEventListener("pointerout", onOut);
		};
	}, []);
}
