// The parts of the frame that only open on demand (a dialog, a panel, another
// screen) are chunks of their own, so the first view does not wait for them.
// This fetches them in a quiet moment after the page loads, one at a time, so
// opening one never waits and the page stays quick to answer a tap.

type Load = () => Promise<unknown>;

/** The longest a chunk waits for a quiet moment, in milliseconds. */
const QUIET_MS = 5000;
/** The wait where the browser has no idle callback (Safari). */
const LATER_MS = 2000;

const waiting: Load[] = [];
let running = false;

function whenQuiet(run: () => void): void {
	if (typeof window.requestIdleCallback === "function") {
		window.requestIdleCallback(run, { timeout: QUIET_MS });
	} else {
		window.setTimeout(run, LATER_MS);
	}
}

function next(): void {
	const load = waiting.shift();
	if (!load) {
		running = false;
		return;
	}
	const after = () => whenQuiet(next);
	// A chunk that did not come is asked for again when it is opened.
	load().then(after, after);
}

/** Fetches these chunks after the page has loaded, in this order. */
export function warmLater(...loads: readonly Load[]): void {
	if (typeof window === "undefined") {
		return;
	}
	waiting.push(...loads);
	if (running) {
		return;
	}
	running = true;
	if (document.readyState === "complete") {
		whenQuiet(next);
	} else {
		window.addEventListener("load", () => whenQuiet(next), { once: true });
	}
}
