// The build check of an open page. It asks /version.json which build is
// deployed: once at the start, when the window gets focus, when the tab is
// shown again and every few minutes. A different build never reloads a page
// the player is using, idle or not, shown or not: it waits for the player's
// next change of screen (lib/fresh-build.ts shouldReloadNow), which Next
// loads in full anyway once the build changed, and then loads the new build
// there, once per build. Only a page that has just loaded and was not
// touched yet loads again at once, before the player has started.
//
// A new service worker that takes over the page never reloads it: the page's
// code is already in memory, and code that is really gone is the stale-code
// guard's (lib/stale-code-guard.ts).
//
// The browser is passed in (WatchPage), so the timing is tested with fake
// timers; components/fresh-build.tsx connects it to the page.

import {
	claimReload,
	deployedBuild,
	type ReloadMarks,
	shouldReloadNow,
} from "./fresh-build";

/** How often an open tab asks which build is deployed. */
export const CHECK_EVERY_MS = 3 * 60_000;
/** A page this young with no input yet: the player has barely started. */
export const JUST_LOADED_MS = 20_000;

/** What the check uses of the page. */
export interface WatchPage {
	/** This page's build (lib/build-id.ts BUILD_ID). */
	build: string;
	/** The answer of /version.json, read as JSON. */
	deployed: () => Promise<unknown>;
	/** Whether the page holds off a reload (the queue, a match on its way). */
	held: () => boolean;
	/** Whether a field that takes typing has the keyboard. */
	editing: () => boolean;
	/** The reload marks of this tab (sessionStorage). */
	marks: ReloadMarks;
	now: () => number;
	reload: () => void;
	/** Whether a form field holds typing that was not sent. */
	unsaved: () => boolean;
}

export interface BuildWatch {
	/** Asks which build is deployed (focus, tab shown, timer). */
	check: () => Promise<void>;
	/** The player typed, clicked or scrolled: the page is in use. */
	input: () => void;
	/** The player moved to another screen of the site. */
	navigated: () => void;
	stop: () => void;
}

/** Starts the check. */
export function watchBuild(page: WatchPage): BuildWatch {
	const loadedAt = page.now();
	let touched = false;
	/** The newer build that waits for the next change of screen. */
	let waiting: string | null = null;
	let asking = false;

	const tryWaiting = (navigated: boolean) => {
		if (!waiting) {
			return;
		}
		const now = shouldReloadNow({
			editing: page.editing(),
			held: page.held(),
			justLoaded: !touched && page.now() - loadedAt < JUST_LOADED_MS,
			navigated,
			unsaved: page.unsaved(),
		});
		if (!now) {
			return;
		}
		const build = waiting;
		waiting = null;
		// Done before for this build: the reload did not help, so the page
		// stays as it is instead of loading again and again.
		if (claimReload(page.marks, { build, kind: "deploy" })) {
			page.reload();
		}
	};

	const check = async () => {
		if (asking) {
			return;
		}
		asking = true;
		try {
			const build = deployedBuild(await page.deployed());
			if (build && build !== page.build) {
				// A newer deploy replaces the build waited for.
				waiting = build;
				tryWaiting(false);
			}
		} catch {
			// No network: asked again on the next focus or tick.
		} finally {
			asking = false;
		}
	};

	const timer = setInterval(check, CHECK_EVERY_MS);
	check();

	return {
		check,
		input: () => {
			touched = true;
		},
		navigated: () => tryWaiting(true),
		stop: () => {
			clearInterval(timer);
			waiting = null;
		},
	};
}
