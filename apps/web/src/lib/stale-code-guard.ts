// The stale-code guard: a page whose code is gone from the site (it is older
// than the deploy, or a chunk failed to load) loads again at once, since it
// is broken anyway. When that load misses a file too, as it can while a
// deploy swaps the site, it tries twice more with a wait. The marks are kept
// in sessionStorage (lib/fresh-build.ts nextReload), so a file that stays
// missing never makes the page loop. A page that works and is in use never
// loads again after a wait: the crash screen of the part that is missing
// offers it. A page that did not start has no crash screen, so it gets a
// note of its own (stuckNote).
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
	target?: {
		href?: unknown;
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
	note: typeof stuckNote
): void {
	let asked = false;
	let touched = false;
	const touch = () => {
		touched = true;
	};
	win.addEventListener("keydown", touch, true);
	win.addEventListener("pointerdown", touch, true);
	const reload = () => {
		// One page often misses several files at once.
		if (asked) {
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
			// A slow page can still start without the file.
			win.setTimeout(() => note(win), 5000);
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
			} else if (tag.toUpperCase() === "LINK") {
				file = target?.href;
			}
			if (typeof file === "string" && isBuilt(file, win.location.origin)) {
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
	return `(${staleCodeGuard.toString()})(window,${id},${nextReload.toString()},${isStaleCodeError.toString()},${isBuiltCodeUrl.toString()},${stuckNote.toString()});`;
}
