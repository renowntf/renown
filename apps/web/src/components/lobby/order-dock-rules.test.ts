import { describe, expect, test } from "bun:test";

import {
	SWIPE_CLOSE_PX,
	SWIPE_MAX_MS,
	swipeCloses,
	trappedFocus,
} from "./order-dock-rules";

const swipe = (over: Partial<Parameters<typeof swipeCloses>[0]> = {}) => ({
	dx: 0,
	dy: SWIPE_CLOSE_PX,
	ms: 200,
	startScrollTop: 0,
	...over,
});

describe("swipeCloses", () => {
	test("a quick swipe down from the top of the sheet closes it", () => {
		expect(swipeCloses(swipe())).toBe(true);
		expect(swipeCloses(swipe({ dx: 40, dy: 180 }))).toBe(true);
	});

	test("a short pull does not", () => {
		expect(swipeCloses(swipe({ dy: SWIPE_CLOSE_PX - 1 }))).toBe(false);
	});

	test("a swipe up does not", () => {
		expect(swipeCloses(swipe({ dy: -200 }))).toBe(false);
	});

	test("a mostly sideways swipe does not", () => {
		expect(swipeCloses(swipe({ dx: 120, dy: 100 }))).toBe(false);
	});

	test("a swipe that starts in a scrolled sheet only scrolls it", () => {
		expect(swipeCloses(swipe({ dy: 200, startScrollTop: 40 }))).toBe(false);
	});

	test("a slow drag is a read, not a swipe", () => {
		expect(swipeCloses(swipe({ ms: SWIPE_MAX_MS + 1 }))).toBe(false);
	});
});

describe("trappedFocus", () => {
	test("Tab past the last control wraps to the first", () => {
		expect(trappedFocus(4, 3, false)).toBe(0);
	});

	test("Shift+Tab before the first wraps to the last", () => {
		expect(trappedFocus(4, 0, true)).toBe(3);
	});

	test("inside the list the browser moves focus as usual", () => {
		expect(trappedFocus(4, 1, false)).toBeNull();
		expect(trappedFocus(4, 2, true)).toBeNull();
	});

	test("focus on the sheet itself goes to the first or last control", () => {
		expect(trappedFocus(4, -1, false)).toBe(0);
		expect(trappedFocus(4, -1, true)).toBe(3);
	});

	test("a sheet with no controls leaves Tab alone", () => {
		expect(trappedFocus(0, -1, false)).toBeNull();
	});
});
