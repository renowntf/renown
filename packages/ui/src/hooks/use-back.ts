"use client";

// The React side of back-entry.ts: page state that comes back on Back and
// Forward, a phone drawer that Back closes, and the screen's scroll.

import {
	drawerOpenIn,
	popDrawer,
	pushDrawer,
	readBack,
	writeBack,
} from "@renown/ui/lib/back-entry";
import {
	type Dispatch,
	type SetStateAction,
	useCallback,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";

/** useState that a visitor gets back on Back and Forward: a filter, a tab,
 * search text. `name` must be unique on the page. The first paint has
 * `initial` (the server has no history); the kept value follows at once. */
export function useBackState<T>(
	name: string,
	initial: T
): [T, Dispatch<SetStateAction<T>>] {
	const [value, setValue] = useState<T>(initial);
	useEffect(() => {
		const restore = () => {
			const kept = readBack<T>(name);
			if (kept !== undefined) {
				setValue(kept);
			}
		};
		restore();
		window.addEventListener("popstate", restore);
		return () => window.removeEventListener("popstate", restore);
	}, [name]);
	const set = useCallback<Dispatch<SetStateAction<T>>>(
		(next) => {
			setValue((previous) => {
				const chosen =
					typeof next === "function"
						? (next as (previous: T) => T)(previous)
						: next;
				writeBack(name, chosen);
				return chosen;
			});
		},
		[name]
	);
	return [value, set];
}

/** While `active` (a drawer open on a phone), Back closes it through
 * `close` and the page stays. Closed any other way, its history entry is
 * taken off again. */
export function useBackCloses(active: boolean, close: () => void): void {
	const id = useId();
	const shut = useRef(close);
	shut.current = close;
	useEffect(() => {
		if (!active) {
			return;
		}
		pushDrawer(id);
		let popped = false;
		const onPop = (event: PopStateEvent) => {
			if (!drawerOpenIn(event.state, id)) {
				popped = true;
				shut.current();
			}
		};
		window.addEventListener("popstate", onPop);
		return () => {
			window.removeEventListener("popstate", onPop);
			if (!popped) {
				popDrawer(id);
			}
		};
	}, [active, id]);
}

const SCROLL = "scroll";
/** How long a restore waits for the page to grow tall enough. */
const RESTORE_MS = 3000;

/** Keeps how far down the screen is on each history entry and takes it back
 * there on Back and Forward, once the screen is tall enough again. `find`
 * gives the element that scrolls (the window when it returns null). */
export function useBackScroll(find: () => HTMLElement | null): void {
	const finder = useRef(find);
	finder.current = find;
	useEffect(() => {
		let restoring = 0;
		const top = () => {
			const box = finder.current();
			return box ? box.scrollTop : window.scrollY;
		};
		const onScroll = (event: Event) => {
			if (restoring) {
				return;
			}
			const box = finder.current();
			const { target } = event;
			if (box ? target !== box : target !== document) {
				return;
			}
			writeBack(SCROLL, Math.round(top()));
		};
		const stop = () => {
			if (restoring) {
				cancelAnimationFrame(restoring);
				restoring = 0;
			}
		};
		const restore = () => {
			stop();
			const want = readBack<number>(SCROLL);
			if (typeof want !== "number") {
				return;
			}
			// The screen may change under it for a while (the next route
			// renders, its data arrives), so the place is held until the
			// time is up or the visitor scrolls.
			const until = performance.now() + RESTORE_MS;
			const step = () => {
				const box = finder.current();
				const now = box ? box.scrollTop : window.scrollY;
				if (Math.abs(now - want) > 1) {
					if (box) {
						box.scrollTop = want;
					} else {
						window.scrollTo(0, want);
					}
				}
				if (performance.now() > until) {
					restoring = 0;
					writeBack(SCROLL, Math.round(top()));
					return;
				}
				restoring = requestAnimationFrame(step);
			};
			restoring = requestAnimationFrame(step);
		};
		const [entry] = performance.getEntriesByType(
			"navigation"
		) as PerformanceNavigationTiming[];
		if (entry?.type === "back_forward" || entry?.type === "reload") {
			restore();
		}
		document.addEventListener("scroll", onScroll, true);
		window.addEventListener("popstate", restore);
		// A visitor who scrolls takes over from the restore.
		window.addEventListener("wheel", stop, { passive: true });
		window.addEventListener("touchstart", stop, { passive: true });
		window.addEventListener("keydown", stop);
		window.addEventListener("pointerdown", stop);
		return () => {
			stop();
			document.removeEventListener("scroll", onScroll, true);
			window.removeEventListener("popstate", restore);
			window.removeEventListener("wheel", stop);
			window.removeEventListener("touchstart", stop);
			window.removeEventListener("keydown", stop);
			window.removeEventListener("pointerdown", stop);
		};
	}, []);
}
