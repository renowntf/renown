import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { afterPageLoad, filesOf } from "./warm-later";

// Heavy parts (three.js for the top bar's bars, currency-3d/shared-renderer.ts)
// wait for the page: nothing starts before the load event and a quiet moment.

const realDocument = globalThis.document;
const realWindow = globalThis.window;
let onLoad: (() => void) | null = null;
let quiet: (() => void) | null = null;

function page(readyState: DocumentReadyState): void {
	globalThis.document = { readyState } as unknown as typeof document;
	globalThis.window = {
		addEventListener: (_name: string, run: () => void) => {
			onLoad = run;
		},
		requestIdleCallback: (run: () => void) => {
			quiet = run;
			return 1;
		},
	} as unknown as typeof window;
}

beforeEach(() => {
	onLoad = null;
	quiet = null;
});

afterEach(() => {
	globalThis.document = realDocument;
	globalThis.window = realWindow;
});

describe("afterPageLoad", () => {
	test("waits for the load event, then for a quiet moment", () => {
		page("interactive");
		let runs = 0;
		afterPageLoad(() => {
			runs += 1;
		});
		expect(quiet).toBeNull();
		onLoad?.();
		expect(runs).toBe(0);
		quiet?.();
		expect(runs).toBe(1);
	});

	test("on a loaded page waits for the quiet moment alone", () => {
		page("complete");
		let runs = 0;
		afterPageLoad(() => {
			runs += 1;
		});
		expect(onLoad).toBeNull();
		expect(runs).toBe(0);
		quiet?.();
		expect(runs).toBe(1);
	});
});

describe("filesOf", () => {
	const real = (chunk: number | string) => Promise.resolve(chunk);
	const bundler = () => ({
		e: real,
		miniCssF: (chunk: number | string) =>
			`static/css/${({ 2: "b", 3: "c" } as Record<string, string>)[chunk]}.css`,
		p: "/_next/",
		u: (chunk: number | string) =>
			`static/chunks/${chunk}.${({ 1: "x", 2: "y" } as Record<string, string>)[chunk]}.js`,
	});

	test("names the code and stylesheets of a part without running it", async () => {
		const pack = bundler();
		let ran = false;
		const files = filesOf(
			() =>
				Promise.all([pack.e(1), pack.e(2), pack.e(3)]).then(() => {
					ran = true;
				}),
			pack
		);
		expect(files).toEqual([
			"/_next/static/chunks/1.x.js",
			"/_next/static/chunks/2.y.js",
			"/_next/static/css/b.css",
			"/_next/static/css/c.css",
		]);
		await Promise.resolve();
		expect(ran).toBe(false);
	});

	test("gives the bundler its own loader back, also after a fault", () => {
		const pack = bundler();
		filesOf(() => pack.e(1), pack);
		expect(pack.e).toBe(real);
		expect(() =>
			filesOf(() => {
				throw new Error("no such part");
			}, pack)
		).toThrow("no such part");
		expect(pack.e).toBe(real);
	});

	test("has no files for a part that came with the page", () => {
		expect(filesOf(() => Promise.resolve({}), bundler())).toBeNull();
	});
});
