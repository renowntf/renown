"use client";

// Whether anybody is at the keys: the party poll tells the API when the
// site sat untouched for INPUT_IDLE_MS, so a leader who walked away hands
// the lead on (game-data party-lead.ts). Only input counts; a tab that is
// open but untouched is idle.

import { INPUT_IDLE_MS } from "@renown/game-data";
import { useCallback, useEffect, useRef } from "react";

const EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"];

/** A function that answers true once the site sat untouched for a while. */
export function useInputIdle(): () => boolean {
	const last = useRef(Date.now());
	useEffect(() => {
		const touch = () => {
			last.current = Date.now();
		};
		for (const name of EVENTS) {
			window.addEventListener(name, touch, { passive: true });
		}
		return () => {
			for (const name of EVENTS) {
				window.removeEventListener(name, touch);
			}
		};
	}, []);
	return useCallback(() => Date.now() - last.current >= INPUT_IDLE_MS, []);
}
