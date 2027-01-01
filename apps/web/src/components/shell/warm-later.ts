// The parts of the frame that only open on demand (a dialog, a panel, another
// screen) are chunks of their own, so the first view does not wait for them.
// This fetches their files in a quiet moment after the page loads, one part at
// a time, so opening one does not wait for the network.
// Fetched only: the code runs, and its stylesheets apply, when the part opens.
// Running all of them after the page held a phone for seconds (#322).

type Load = () => Promise<unknown>;

/** What webpack puts in every chunk: how it fetches the other ones. */
interface Bundler {
	/** Loads a chunk, its code and its stylesheet. import() calls it at once. */
	e: (chunk: number | string) => Promise<unknown>;
	/** The address of a chunk's stylesheet, in the folder `p`. */
	miniCssF?: (chunk: number | string) => string;
	/** Where the built files are. */
	p: string;
	/** The address of a chunk's code, in the folder `p`. */
	u: (chunk: number | string) => string;
}

declare const __webpack_require__: Bundler | undefined;

/** The longest a chunk waits for a quiet moment, in milliseconds. */
const QUIET_MS = 5000;
/** The wait where the browser has no idle callback (Safari). */
const LATER_MS = 2000;

const waiting: Load[] = [];
const fetched = new Set<string>();
let running = false;

function whenQuiet(run: () => void): void {
	if (typeof window.requestIdleCallback === "function") {
		window.requestIdleCallback(run, { timeout: QUIET_MS });
	} else {
		window.setTimeout(run, LATER_MS);
	}
}

/** The files a part needs, without loading it: the bundler only notes which
 * chunks the part asks for. Null for a part that is no chunk of its own. */
export function filesOf(load: Load, bundler: Bundler): string[] | null {
	const chunks: (number | string)[] = [];
	const real = bundler.e;
	bundler.e = (chunk) => {
		chunks.push(chunk);
		// Never answered, so the part does not run.
		return new Promise(() => undefined);
	};
	try {
		load();
	} finally {
		bundler.e = real;
	}
	if (chunks.length === 0) {
		return null;
	}
	return (
		chunks
			.flatMap((chunk) => [bundler.u(chunk), bundler.miniCssF?.(chunk) ?? ""])
			// A chunk with no code, or no stylesheet, has no name for it.
			.filter((file) => file && !file.includes("undefined"))
			.map((file) => bundler.p + file)
	);
}

/** Puts a file in the browser's cache. */
async function fetchFile(file: string): Promise<void> {
	if (fetched.has(file)) {
		return;
	}
	fetched.add(file);
	const response = await fetch(file, { priority: "low" });
	// Read to the end: a body nobody reads may be dropped.
	await response.arrayBuffer();
}

/** Fetches the files of this part now, without running it. Give it the plain
 * import()s: a load that remembers its answer would wait for it for good. */
export async function fetchPart(load: Load): Promise<void> {
	const files =
		typeof __webpack_require__ === "undefined"
			? null
			: filesOf(load, __webpack_require__);
	if (files) {
		await Promise.all(files.map(fetchFile));
	} else {
		await load();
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
	fetchPart(load).then(after, after);
}

/** Runs this in the first quiet moment after the page has loaded. */
export function afterPageLoad(run: () => void): void {
	if (document.readyState === "complete") {
		whenQuiet(run);
	} else {
		window.addEventListener("load", () => whenQuiet(run), { once: true });
	}
}

/** Fetches the files of these parts after the page has loaded, in this order. */
export function warmLater(...loads: readonly Load[]): void {
	if (typeof window === "undefined") {
		return;
	}
	waiting.push(...loads);
	if (running) {
		return;
	}
	running = true;
	afterPageLoad(next);
}
