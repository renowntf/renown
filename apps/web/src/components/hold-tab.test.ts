import { describe, expect, test } from "bun:test";

import { nextTabStop } from "./hold-tab";

describe("Tab in a sheet over the page", () => {
	test("goes round at its ends", () => {
		expect(nextTabStop(4, 3, false)).toBe(0);
		expect(nextTabStop(4, 0, true)).toBe(3);
		expect(nextTabStop(1, 0, false)).toBe(0);
		expect(nextTabStop(1, 0, true)).toBe(0);
	});

	test("between them it is the browser's own", () => {
		expect(nextTabStop(4, 0, false)).toBeNull();
		expect(nextTabStop(4, 2, false)).toBeNull();
		expect(nextTabStop(4, 3, true)).toBeNull();
	});

	test("from the sheet itself it starts at the first stop, or the last", () => {
		expect(nextTabStop(4, -1, false)).toBe(0);
		expect(nextTabStop(4, -1, true)).toBe(3);
	});

	test("a sheet with nothing to stop at keeps the focus", () => {
		expect(nextTabStop(0, -1, false)).toBe(-1);
		expect(nextTabStop(0, -1, true)).toBe(-1);
	});
});
