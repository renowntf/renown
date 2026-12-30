// The stale-code guard: a page whose code is gone from the site (it is older
// than the deploy, or a chunk failed to load) loads again at once, since it
// is broken anyway. A script is asked for once more first (askAgain): now and
// then the browser drops every script still on its way through the service
// worker, though the site has them all (#864). When that load misses a file
// too, as it can while a deploy swaps the site, it tries twice more with a
// wait. The marks are kept in sessionStorage (lib/fresh-build.ts nextReload),
// so a file that stays missing never makes the page loop. A page that works
// and is in use never loads again after a wait: the crash screen of the part
// that is missing offers it. A page that did not start has no crash screen,
// so it gets a note of its own (stuckNote). Without a network it never loads
// again: a stored page opens there, and a new load brings its missing file no
// sooner.
//
// It runs as an inline script at the top of every page (app/layout.tsx),
// before any of the site's code: a chunk that the page's HTML names and
// that fails to load would otherwise fail before React starts, with no
// listener of the app in place to see it.

import {
	isBuiltCodeUrl,
	isStaleCodeError,
	nextReload,
	type ReloadMarks,
} from "./fresh-build";

const BACKSLASH = String.fromCharCode(92);

/** A failed load or an error, as the window reports it. */
export interface GuardEvent {
	error?: unknown;
	message?: unknown;
	reason?: unknown;
	stopImmediatePropagation?: () => void;
	target?: {
		href?: unknown;
		rel?: unknown;
		remove?: () => void;
		src?: unknown;
		tagName?: unknown;
	} | null;
}

/** What the guard uses of the page's window. */
export interface GuardWindow {
	addEventListener: (
		type: "error" | "keydown" | "pointerdown" | "unhandledrejection",
		listener: (event: GuardEvent) => void,
		capture?: boolean
	) => void;
	readonly document: Document;
	location: { origin: string; reload: () => void };
	readonly navigator?: { readonly onLine: boolean };
	/** There until the page's own code has started (lib/early-tap.ts). */
	renownAwake?: () => void;
	readonly sessionStorage: ReloadMarks;
	setTimeout: (run: () => void, wait: number) => unknown;
}

/**
 * Says that the page did not load in full and offers to load it again, when
 * its code has not started. Gone if it starts after all. A link, as a press
 * on a button is kept for the page's code (lib/early-tap.ts). Uses nothing
 * outside its own body, like the guard.
 */
export function stuckNote(win: GuardWindow): void {
	const wake = win.renownAwake;
	if (!wake) {
		return;
	}
	const page = win.document;
	const note = page.createElement("div");
	note.setAttribute("role", "alert");
	note.style.cssText =
		"position:fixed;z-index:2147483647;left:16px;right:16px;bottom:16px;max-width:440px;margin:0 auto;padding:16px;box-sizing:border-box;border-radius:6px;background:#f4ead7;color:#2a2725;font:16px/1.5 system-ui,sans-serif;box-shadow:0 4px 24px rgba(0,0,0,.5)";
	const words = page.createElement("p");
	words.style.cssText = "margin:0 0 12px";
	words.textContent =
		"Renown did not load in full, most often because the site was just updated.";
	const again = page.createElement("a");
	again.href = "";
	again.style.cssText =
		"display:block;padding:12px 16px;border-radius:4px;background:#b8383b;color:#fff3e2;font-weight:700;text-align:center;text-decoration:none";
	again.textContent = "Load again";
	again.addEventListener("click", (event) => {
		event.preventDefault();
		win.location.reload();
	});
	note.append(words, again);
	page.body.append(note);
	win.renownAwake = () => {
		note.remove();
		wake();
	};
}

/**
 * Asks once more for a script of the site that did not load. The page's code
 * hears nothing of the first failure: the new script tells the first one how
 * it went, as whoever waits for the file listens there. False when it was
 * asked for again before. Uses nothing outside its own body, like the guard.
 */
export function askAgain(win: GuardWindow, failed: unknown): boolean {
	const mark = "data-asked-again";
	const first = failed as HTMLScriptElement;
	if (!first.parentNode || first.hasAttribute(mark)) {
		return false;
	}
	// A copy made by the browser would count as one that already ran.
	const second = win.document.createElement("script");
	for (const { name, value } of Array.from(first.attributes)) {
		if (name !== "id") {
			second.setAttribute(name, value);
		}
	}
	second.async = first.async;
	first.setAttribute(mark, "");
	second.setAttribute(mark, "");
	for (const type of ["load", "error"]) {
		second.addEventListener(type, () => first.dispatchEvent(new Event(type)));
	}
	// After the first one, which is the one the site's code finds.
	first.after(second);
	return true;
}

/**
 * Listens for code of this build that fails to load and loads the page
 * again, once for each load of the page. Uses nothing outside its own body
 * and its arguments: its text is the inline script (staleCodeGuardScript).
 */
export function staleCodeGuard(
	win: GuardWindow,
	build: string,
	next: typeof nextReload,
	isStale: typeof isStaleCodeError,
	isBuilt: typeof isBuiltCodeUrl,
	note: typeof stuckNote,
	again: typeof askAgain
): void {
	let asked = false;
	let told = false;
	let touched = false;
	const touch = () => {
		touched = true;
	};
	win.addEventListener("keydown", touch, true);
	win.addEventListener("pointerdown", touch, true);
	// A slow page can still start without the file.
	const tell = () => {
		if (!told) {
			told = true;
			win.setTimeout(() => note(win), 5000);
		}
	};
	const reload = () => {
		// One page often misses several files at once.
		if (asked) {
			return;
		}
		// Not counted: with the network back, a missing file may load the page.
		if (win.navigator?.onLine === false) {
			tell();
			return;
		}
		asked = true;
		let wait: number | null = null;
		try {
			wait = next(win.sessionStorage, build);
		} catch {
			// Storage that cannot be used counts nothing: no reload.
		}
		if (wait === null) {
			tell();
		} else if (wait === 0) {
			win.location.reload();
		} else {
			win.setTimeout(() => {
				// The page works and is in use: it is not taken away.
				if (win.renownAwake || !touched) {
					win.location.reload();
				}
			}, wait);
		}
	};
	// Capture: a script or style that fails to load does not bubble.
	win.addEventListener(
		"error",
		(event) => {
			const { target } = event;
			const tag = typeof target?.tagName === "string" ? target.tagName : "";
			let file: unknown = null;
			if (tag.toUpperCase() === "SCRIPT") {
				file = target?.src;
			} else if (
				tag.toUpperCase() === "LINK" &&
				// Only asked for early: the script or style that uses the file asks
				// for it again.
				target?.rel !== "preload" &&
				target?.rel !== "modulepreload"
			) {
				file = target?.href;
			}
			if (typeof file === "string" && isBuilt(file, win.location.origin)) {
				if (target?.src && again(win, target)) {
					event.stopImmediatePropagation?.();
					return;
				}
				// The site's code waits two minutes for a script that is still in
				// the page, though it failed: without it, it asks for it again.
				if (target?.src) {
					target.remove?.();
				}
				reload();
			} else if (isStale(event.error) || isStale(event.message)) {
				reload();
			}
		},
		true
	);
	win.addEventListener("unhandledrejection", (event) => {
		if (isStale(event.reason)) {
			reload();
		}
	});
}

/** The inline script that starts the guard for a build. */
export function staleCodeGuardScript(build: string): string {
	const id = JSON.stringify(build).replaceAll("<", `${BACKSLASH}u003c`);
	return `(${staleCodeGuard.toString()})(window,${id},${nextReload.toString()},${isStaleCodeError.toString()},${isBuiltCodeUrl.toString()},${stuckNote.toString()},${askAgain.toString()});`;
}
