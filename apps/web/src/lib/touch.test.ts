import { expect, test } from "bun:test";

import { atEdge, besideOf, PULL_READY, pullShown, swipeStep } from "./touch";

test("a swipe to the left brings the next one, to the right the one before", () => {
	expect(swipeStep(-120, 10, 200)).toBe(1);
	expect(swipeStep(120, -10, 200)).toBe(-1);
});

test("a short, a slow or a slanted move is no swipe", () => {
	expect(swipeStep(-40, 0, 100)).toBe(0);
	expect(swipeStep(-200, 0, 1200)).toBe(0);
	expect(swipeStep(-100, 80, 200)).toBe(0);
});

test("the edges belong to the phone's own Back", () => {
	expect(atEdge(5, 390)).toBe(true);
	expect(atEdge(385, 390)).toBe(true);
	expect(atEdge(195, 390)).toBe(false);
});

test("the mark comes half as far as the finger, and stops", () => {
	expect(pullShown(-30)).toBe(0);
	expect(pullShown(60)).toBe(30);
	expect(pullShown(60)).toBeLessThan(PULL_READY);
	expect(pullShown(1000)).toBe(pullShown(400));
	expect(pullShown(1000)).toBeGreaterThanOrEqual(PULL_READY);
});

test("a row ends at its ends", () => {
	expect(besideOf(0, 1, 3)).toBe(1);
	expect(besideOf(2, 1, 3)).toBeNull();
	expect(besideOf(0, -1, 3)).toBeNull();
	expect(besideOf(-1, 1, 3)).toBeNull();
	expect(besideOf(1, 0, 3)).toBeNull();
});
