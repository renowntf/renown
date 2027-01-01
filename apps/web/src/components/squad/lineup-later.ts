"use client";

// When the home lobby's squad starts three.js on a phone. Building the
// models is the heaviest work the lobby does, so on a phone it waits until
// the page has loaded and either the player has touched it or a few quiet
// seconds have passed; the first view comes up and answers first. Until
// then each merc stands as their class's traced outline (class-shape.tsx
// ClassShape), never an empty place, as they do on a wider screen for the
// moment the models load. Their files come down while it waits (`loaded`):
// that costs the page nothing, and the mercs stand sooner once it is over.
// Wider screens start at once.

/** The width the lobby lays out for a phone (styles/lobby/phone.css). */
const PHONE_QUERY = "(max-width: 760px)";
/** With no touch, the models come in this long after the page loads. */
const QUIET_MS = 6000;
/** What counts as the player using the page. */
const USE_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart"] as const;

/** True on a phone-sized screen, where the 3D squad waits (whenPhoneFree). */
function phoneLayout(): boolean {
	return window.matchMedia(PHONE_QUERY).matches;
}

/** Calls `go` at once on a wider screen; on a phone once the page has
 * loaded and then been used or left quiet for QUIET_MS, in an idle moment.
 * `loaded` runs before it, as soon as the page has loaded or been used.
 * The returned function stops the wait. */
export function whenPhoneFree(go: () => void, loaded: () => void): () => void {
	if (!phoneLayout()) {
		loaded();
		go();
		return () => undefined;
	}
	let done = false;
	let timer: number | undefined;
	let idle: number | undefined;
	const unlisten = () => {
		window.removeEventListener("load", afterLoad);
		for (const type of USE_EVENTS) {
			window.removeEventListener(type, start, true);
		}
		window.clearTimeout(timer);
	};
	function start() {
		if (done) {
			return;
		}
		done = true;
		unlisten();
		loaded();
		if (typeof window.requestIdleCallback === "function") {
			idle = window.requestIdleCallback(go, { timeout: 1500 });
		} else {
			timer = window.setTimeout(go, 200);
		}
	}
	function afterLoad() {
		loaded();
		timer = window.setTimeout(start, QUIET_MS);
	}
	for (const type of USE_EVENTS) {
		window.addEventListener(type, start, { capture: true, passive: true });
	}
	if (document.readyState === "complete") {
		afterLoad();
	} else {
		window.addEventListener("load", afterLoad, { once: true });
	}
	return () => {
		unlisten();
		done = true;
		if (idle !== undefined) {
			window.cancelIdleCallback(idle);
		}
		window.clearTimeout(timer);
	};
}
