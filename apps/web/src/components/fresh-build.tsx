"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { BUILD_ID } from "@/lib/build-id";
import { type BuildWatch, watchBuild } from "@/lib/build-watch";
import { isEditable, sameScreen } from "@/lib/fresh-build";
import { type Field, trackUnsavedInput } from "@/lib/unsaved-input";

// Keeps an open page on the deployed build: connects the build check
// (lib/build-watch.ts) to the page's focus, tab, input and screen changes.
// A new deploy loads on the next change of screen, never on a tab left idle,
// hidden or behind the game. Code of a build that is gone is the stale-code
// guard's (lib/stale-code-guard.ts, an inline script in app/layout.tsx).
//
// Off in development, where the dev server reloads by itself.

/** Screens that are in the queue or have a match on the way, by count. */
let holds = 0;

/**
 * Keeps a waiting reload off while `held` is true: the queue, a found match,
 * a server that is ready to join.
 */
export function useQuietReloadHold(held: boolean): void {
	useEffect(() => {
		if (!held) {
			return;
		}
		holds += 1;
		return () => {
			holds -= 1;
		};
	}, [held]);
}

/** What the player does that means the tab is in use. */
const INPUT_EVENTS = ["keydown", "pointerdown", "wheel", "touchstart"] as const;

/** The form field an event came from, or null. */
function fieldOf(target: EventTarget | null): (Element & Field) | null {
	return target instanceof Element && isEditable(target as HTMLElement)
		? (target as Element & Field)
		: null;
}

export function FreshBuild() {
	const pathname = usePathname();
	const watch = useRef<BuildWatch | null>(null);
	const lastPath = useRef(pathname);

	useEffect(() => {
		if (process.env.NODE_ENV !== "production") {
			return;
		}
		const fields = trackUnsavedInput();
		const watching = watchBuild({
			build: BUILD_ID,
			deployed: () =>
				fetch("/version.json", { cache: "no-store" }).then((response) =>
					response.ok ? response.json() : null
				),
			editing: () => isEditable(document.activeElement as HTMLElement | null),
			held: () => holds > 0,
			marks: window.sessionStorage,
			now: () => Date.now(),
			reload: () => window.location.reload(),
			unsaved: () => fields.unsaved(),
		});
		watch.current = watching;

		const onInput = () => watching.input();
		const onFocus = () => {
			watching.check();
		};
		const onVisibility = () => {
			if (document.visibilityState === "visible") {
				watching.check();
			}
		};
		const onFieldFocus = (event: FocusEvent) => {
			const field = fieldOf(event.target);
			if (field) {
				fields.focus(field);
			}
		};
		const onFieldInput = (event: Event) => {
			const field = fieldOf(event.target);
			if (field) {
				fields.input(field);
			}
		};
		const onSubmit = (event: SubmitEvent) => {
			if (event.target instanceof HTMLFormElement) {
				fields.sent(
					[...event.target.elements].filter(
						(element): element is Element & Field => fieldOf(element) !== null
					)
				);
			}
		};
		for (const type of INPUT_EVENTS) {
			window.addEventListener(type, onInput, { capture: true, passive: true });
		}
		window.addEventListener("focus", onFocus);
		document.addEventListener("visibilitychange", onVisibility);
		document.addEventListener("focusin", onFieldFocus, true);
		document.addEventListener("input", onFieldInput, true);
		document.addEventListener("submit", onSubmit, true);
		return () => {
			for (const type of INPUT_EVENTS) {
				window.removeEventListener(type, onInput, { capture: true });
			}
			window.removeEventListener("focus", onFocus);
			document.removeEventListener("visibilitychange", onVisibility);
			document.removeEventListener("focusin", onFieldFocus, true);
			document.removeEventListener("input", onFieldInput, true);
			document.removeEventListener("submit", onSubmit, true);
			watching.stop();
			watch.current = null;
		};
	}, []);

	// Another screen: the new build loads it in full instead of in place.
	useEffect(() => {
		const from = lastPath.current;
		lastPath.current = pathname;
		if (!sameScreen(from, pathname)) {
			watch.current?.navigated();
		}
	}, [pathname]);

	return null;
}
