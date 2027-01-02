"use client";

// A phone's gestures for the whole site (lib/touch-watch.ts), and the mark
// that comes down with a pull at the top of a screen (styles/base/touch.css).

import { CREDENZA_PHONE } from "@renown/ui/components/credenza";
import { useEffect, useRef } from "react";

import { SLIDES, watchTabs } from "@/lib/tab-mark";
import { watchTouch } from "@/lib/touch-watch";

/** Mounted once, in the providers. */
export function TouchGestures() {
	const mark = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!mark.current) {
			return;
		}
		const phone = window.matchMedia(CREDENZA_PHONE);
		const slides = window.matchMedia(SLIDES);
		const stopTouch = watchTouch(mark.current, () => phone.matches);
		const stopTabs = watchTabs(() => slides.matches);
		return () => {
			stopTouch();
			stopTabs();
		};
	}, []);
	return (
		<div aria-hidden="true" className="rn-pull" data-testid="pull" ref={mark}>
			<svg aria-hidden="true" viewBox="0 0 16 16">
				<path d="M13 8a5 5 0 1 1-1.5-3.6M13 1.5v3.4H9.6" />
			</svg>
		</div>
	);
}
