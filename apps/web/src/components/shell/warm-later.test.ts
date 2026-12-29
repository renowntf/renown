import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { afterPageLoad } from "./warm-later";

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
