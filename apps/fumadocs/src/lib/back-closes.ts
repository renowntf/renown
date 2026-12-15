"use client";

import { useEffect, useId, useRef, useState } from "react";

// Back closes a phone drawer (search, Ask AI, the docs menu, "On this page")
// and the page stays. While a drawer is open it has a history entry of its
// own over the page's, at the same address (its id in history.state.rnDrawers,
// the router's state kept). Back takes that entry off and closes the drawer;
// a drawer closed any other way takes its entry off itself. The same rules
// as renown.tf (packages/ui/src/lib/back-entry.ts).

const DRAWERS = "rnDrawers";
/** Where the docs turn into their phone layout (styles/drawers.css). */
const PHONE = "(max-width: 760px)";

function drawersIn(state: unknown): string[] {
	if (!(state && typeof state === "object")) {
		return [];
	}
	const list = (state as Record<string, unknown>)[DRAWERS];
	return Array.isArray(list)
		? list.filter((id): id is string => typeof id === "string")
		: [];
}

/** True on a phone. False on the server and while the page hydrates. */
export function usePhone(): boolean {
	const [phone, setPhone] = useState(false);
	useEffect(() => {
		const query = window.matchMedia(PHONE);
		const sync = () => setPhone(query.matches);
		sync();
		query.addEventListener("change", sync);
		return () => query.removeEventListener("change", sync);
	}, []);
	return phone;
}

/** While `active`, Back calls `close` instead of leaving the page. */
export function useBackCloses(active: boolean, close: () => void): void {
	const id = useId();
	const shut = useRef(close);
	shut.current = close;
	useEffect(() => {
		if (!active) {
			return;
		}
		const state = (window.history.state ?? {}) as Record<string, unknown>;
		const open = drawersIn(state);
		if (open.at(-1) !== id) {
			window.history.pushState({ ...state, [DRAWERS]: [...open, id] }, "");
		}
		let popped = false;
		const onPop = (event: PopStateEvent) => {
			if (!drawersIn(event.state).includes(id)) {
				popped = true;
				shut.current();
			}
		};
		window.addEventListener("popstate", onPop);
		return () => {
			window.removeEventListener("popstate", onPop);
			if (!popped && drawersIn(window.history.state).at(-1) === id) {
				window.history.back();
			}
		};
	}, [active, id]);
}
