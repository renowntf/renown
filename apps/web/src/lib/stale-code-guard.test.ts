import { beforeEach, describe, expect, test } from "bun:test";

import {
	type GuardEvent,
	type GuardWindow,
	staleCodeGuardScript,
} from "./stale-code-guard";
import { memoryMarks } from "./test-marks";

// The guard as the page runs it: the text of the inline script, run against
// a window stood in for. Each "page load" runs the script again with the
// same sessionStorage, as a reload does.

const ORIGIN = "https://renown.tf";

let marks: ReturnType<typeof memoryMarks>;
let onLine: boolean;
let reloads: number;
let timers: { run: () => void; wait: number }[];

/** A page stood in for: the notes on it, and the link of the last one. */
function fakePage() {
	const notes = new Set<unknown>();
	let link: (() => void) | undefined;
	const makes = () => {
		const self = {
			addEventListener: (_: string, listener: (event: unknown) => void) => {
				link = () => listener({ preventDefault: () => undefined });
			},
			append: () => undefined,
			remove: () => notes.delete(self),
			setAttribute: () => undefined,
			style: {},
		};
		return self;
	};
	return {
		document: {
			body: { append: (note: unknown) => notes.add(note) },
			createElement: (tag: string) =>
				tag === "script" ? new FakeScript() : makes(),
		} as unknown as Document,
		notes,
		press: () => link?.(),
	};
}

/** A script in a page: its attributes, its listeners, what comes after it. */
class FakeScript {
	readonly attributes: { name: string; value: string }[] = [];
	readonly heard: string[] = [];
	readonly tagName = "SCRIPT";
	async = false;
	next: FakeScript | null = null;
	parentNode: object | null = null;
	private readonly listeners = new Map<string, () => void>();

	get src() {
		return this.attributes.find(({ name }) => name === "src")?.value ?? "";
	}
	addEventListener(type: string, listener: () => void) {
		this.listeners.set(type, listener);
	}
	after(next: FakeScript) {
		next.parentNode = this.parentNode;
		this.next = next;
	}
	/** What the browser does when the file came, or did not. */
	answer(type: "error" | "load") {
		this.listeners.get(type)?.();
	}
	dispatchEvent(event: Event) {
		this.heard.push(event.type);
	}
	hasAttribute(wanted: string) {
		return this.attributes.some(({ name }) => name === wanted);
	}
	remove() {
		this.parentNode = null;
	}
	setAttribute(name: string, value: string) {
		this.attributes.push({ name, value });
	}
}

/** A script of the site in the page. */
function builtScript() {
	const script = new FakeScript();
	script.parentNode = {};
	script.async = true;
	script.setAttribute("id", "_R_");
	script.setAttribute("src", `${ORIGIN}/_next/static/chunks/2700-1a2b.js`);
	return script;
}

/** Lets the reload that waits happen. */
const runTimers = () => {
	for (const { run } of timers.splice(0)) {
		run();
	}
};

/**
 * One load of the page: runs the inline script, answers its listeners. Its
 * own code has started, unless `started` is false.
 */
function loadPage(build = "b1", started = true) {
	const page = fakePage();
	let woken = 0;
	const listeners = new Map<string, (event: GuardEvent) => void>();
	const win: GuardWindow = {
		addEventListener: (type, listener) => {
			listeners.set(type, listener);
		},
		document: page.document,
		location: {
			origin: ORIGIN,
			reload: () => {
				reloads += 1;
			},
		},
		navigator: {
			get onLine() {
				return onLine;
			},
		},
		sessionStorage: marks,
		setTimeout: (run, wait) => timers.push({ run, wait }),
	};
	new Function("window", staleCodeGuardScript(build))(win);
	if (!started) {
		win.renownAwake = () => {
			woken += 1;
		};
	}
	return {
		notes: page.notes,
		pressNote: page.press,
		touch: (type: "keydown" | "pointerdown") => listeners.get(type)?.({}),
		wake: () => win.renownAwake?.(),
		woken: () => woken,
		error: (event: GuardEvent) => listeners.get("error")?.(event),
		rejection: (reason: unknown) =>
			listeners.get("unhandledrejection")?.({ reason }),
	};
}

const missingChunk: GuardEvent = {
	target: {
		src: `${ORIGIN}/_next/static/chunks/app/play/page-1a2b.js`,
		tagName: "SCRIPT",
	},
};

beforeEach(() => {
	marks = memoryMarks();
	onLine = true;
	reloads = 0;
	timers = [];
});

describe("the stale-code guard", () => {
	test("a chunk that fails to load reloads at once, then after a wait, then never", () => {
		loadPage().error(missingChunk);
		expect(reloads).toBe(1);
		expect(marks.keys()).toEqual(["renown-reload:stale-code:b1"]);
		for (const [wait, after] of [
			[4000, 2],
			[15_000, 3],
		] as const) {
			loadPage().error(missingChunk);
			expect(reloads).toBe(after - 1);
			expect(timers.map((timer) => timer.wait)).toEqual([wait]);
			runTimers();
			expect(reloads).toBe(after);
		}
		// The third reload still misses the chunk: the page stays. Its code has
		// started, so the crash screen says it and there is no note.
		const last = loadPage();
		last.error(missingChunk);
		runTimers();
		expect(reloads).toBe(3);
		expect(last.notes.size).toBe(0);
	});

	test("a page that works and is in use is not taken away after a wait", () => {
		for (const type of ["keydown", "pointerdown"] as const) {
			marks = memoryMarks();
			loadPage().error(missingChunk);
			reloads = 0;
			const page = loadPage();
			page.error(missingChunk);
			page.touch(type);
			runTimers();
			expect(reloads).toBe(0);
			page.error(missingChunk);
			expect(timers).toEqual([]);
			expect(page.notes.size).toBe(0);
		}
	});

	test("a page that did not start loads again, however often it is pressed", () => {
		loadPage().error(missingChunk);
		const page = loadPage("b1", false);
		page.touch("pointerdown");
		page.error(missingChunk);
		runTimers();
		expect(reloads).toBe(2);
	});

	test("a page that never starts says so once, and its link loads it again", () => {
		for (let load = 0; load < 3; load += 1) {
			loadPage("b1", false).error(missingChunk);
			runTimers();
		}
		const page = loadPage("b1", false);
		page.error(missingChunk);
		page.error(missingChunk);
		expect(timers.map((timer) => timer.wait)).toEqual([5000]);
		expect(page.notes.size).toBe(0);
		runTimers();
		expect(page.notes.size).toBe(1);
		expect(reloads).toBe(3);
		page.pressNote();
		expect(reloads).toBe(4);
		// It starts after all: the note goes, and the page wakes as always.
		page.wake();
		expect(page.notes.size).toBe(0);
		expect(page.woken()).toBe(1);
	});

	test("without a network the page never loads again, and with it back it can", () => {
		onLine = false;
		const page = loadPage();
		page.error(missingChunk);
		page.error(missingChunk);
		runTimers();
		expect(reloads).toBe(0);
		expect(marks.keys()).toEqual([]);
		expect(page.notes.size).toBe(0);
		onLine = true;
		page.error(missingChunk);
		expect(reloads).toBe(1);
	});

	test("a page that does not start without a network says so once", () => {
		onLine = false;
		const page = loadPage("b1", false);
		page.error(missingChunk);
		page.error(missingChunk);
		expect(timers.map((timer) => timer.wait)).toEqual([5000]);
		runTimers();
		expect(page.notes.size).toBe(1);
		expect(reloads).toBe(0);
	});

	test("a script of the site that failed is taken out of the page", () => {
		let removed = 0;
		const remove = () => {
			removed += 1;
		};
		const page = loadPage();
		page.error({ target: { ...missingChunk.target, remove } });
		expect(removed).toBe(1);
		page.error({
			target: {
				remove,
				src: "https://data.amajor.ai/js/script.js",
				tagName: "SCRIPT",
			},
		});
		page.error({
			target: {
				href: `${ORIGIN}/_next/static/css/3c4d.css`,
				remove,
				tagName: "LINK",
			},
		});
		expect(removed).toBe(1);
	});

	test("several files that one page misses count as one", () => {
		loadPage().error(missingChunk);
		const second = loadPage();
		second.error(missingChunk);
		second.error(missingChunk);
		second.rejection(new Error("Loading chunk 7 failed."));
		expect(timers.map((timer) => timer.wait)).toEqual([4000]);
	});

	test("a chunk that fails much later in the same tab reloads at once again", () => {
		const longAgo = String(Date.now() - 6 * 60 * 1000);
		marks.setItem(
			"renown-reload:stale-code:b1",
			[longAgo, longAgo, longAgo].join(",")
		);
		loadPage().error(missingChunk);
		expect(reloads).toBe(1);
	});

	test("a later build starts from its own first reload", () => {
		loadPage("b1").error(missingChunk);
		loadPage("b2").error(missingChunk);
		expect(reloads).toBe(2);
		expect(timers).toEqual([]);
	});

	test("a script the browser dropped is asked for again, and the page stays", () => {
		const page = loadPage();
		const first = builtScript();
		let stopped = 0;
		page.error({
			stopImmediatePropagation: () => {
				stopped += 1;
			},
			target: first,
		});
		expect(reloads).toBe(0);
		// The site's code does not hear of it, and still finds the first one.
		expect(stopped).toBe(1);
		expect(first.parentNode).not.toBeNull();
		const second = first.next;
		expect(second?.src).toBe(first.src);
		expect(second?.async).toBe(true);
		expect(second?.hasAttribute("id")).toBe(false);
		second?.answer("load");
		expect(first.heard).toEqual(["load"]);
		expect(reloads).toBe(0);
	});

	test("a file that was only asked for early does not reload the page", () => {
		const page = loadPage();
		for (const rel of ["preload", "modulepreload"]) {
			page.error({
				target: {
					href: `${ORIGIN}/_next/static/chunks/webpack-1a2b.js`,
					rel,
					tagName: "LINK",
				},
			});
		}
		expect(reloads).toBe(0);
		page.error({
			target: {
				href: `${ORIGIN}/_next/static/css/3c4d.css`,
				rel: "stylesheet",
				tagName: "LINK",
			},
		});
		expect(reloads).toBe(1);
	});

	test("a script that fails again reloads the page, and is not asked for a third time", () => {
		const page = loadPage();
		const first = builtScript();
		page.error({ target: first });
		const second = first.next as FakeScript;
		page.error({ target: second });
		expect(second.next).toBeNull();
		expect(second.parentNode).toBeNull();
		expect(reloads).toBe(1);
		// Whoever waits for the file hears it from the first one.
		second.answer("error");
		expect(first.heard).toEqual(["error"]);
		page.error({ target: first });
		expect(first.next).toBe(second);
		expect(first.parentNode).toBeNull();
		expect(reloads).toBe(1);
	});

	test("a CSS chunk, a ChunkLoadError and a failed dynamic import", () => {
		loadPage("css").error({
			target: { href: `${ORIGIN}/_next/static/css/3c4d.css`, tagName: "LINK" },
		});
		const chunkError = new Error("Loading chunk 4821 failed.");
		chunkError.name = "ChunkLoadError";
		loadPage("chunk").rejection(chunkError);
		loadPage("import").rejection(
			new TypeError(
				`Failed to fetch dynamically imported module: ${ORIGIN}/_next/static/chunks/a.js`
			)
		);
		loadPage("message").error({
			message: "Uncaught ChunkLoadError: Loading chunk 7 failed",
		});
		expect(reloads).toBe(4);
	});

	test("leaves other failures alone", () => {
		const page = loadPage();
		page.error({
			target: { src: "https://data.amajor.ai/js/script.js", tagName: "SCRIPT" },
		});
		page.error({ target: { src: `${ORIGIN}/assets/a.png`, tagName: "IMG" } });
		page.error({
			error: new TypeError("x is undefined"),
			message: "x is undefined",
		});
		page.rejection(new Error("Failed to fetch"));
		expect(reloads).toBe(0);
	});

	test("storage that cannot be used allows no reload, and a note", () => {
		const page = fakePage();
		const win = {
			addEventListener: (
				type: string,
				listener: (event: GuardEvent) => void
			) => {
				if (type === "error") {
					listener(missingChunk);
				}
			},
			document: page.document,
			location: {
				origin: ORIGIN,
				reload: () => {
					reloads += 1;
				},
			},
			get sessionStorage(): never {
				throw new Error("SecurityError");
			},
			renownAwake: () => undefined,
			setTimeout: (run: () => void, wait: number) => timers.push({ run, wait }),
		};
		new Function("window", staleCodeGuardScript("b1"))(win);
		runTimers();
		expect(reloads).toBe(0);
		expect(page.notes.size).toBe(1);
	});

	test("the build id cannot close the script tag", () => {
		const script = staleCodeGuardScript("</script><script>alert(1)//");
		expect(script).not.toContain("</script>");
	});
});
