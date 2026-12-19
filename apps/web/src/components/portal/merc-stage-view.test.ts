import { describe, expect, test } from "bun:test";

import {
	clampView,
	HOME,
	panBy,
	panLimit,
	ZOOM_MAX,
	zoomBy,
} from "./merc-stage-view";

describe("the loadout stage's zoom and pan (#211)", () => {
	test("zoom stays between 1 and the most", () => {
		expect(zoomBy(HOME, 0.5).zoom).toBe(1);
		expect(zoomBy(HOME, 100).zoom).toBe(ZOOM_MAX);
		expect(zoomBy(HOME, 2).zoom).toBe(2);
	});

	test("he follows the drag: right moves him right, down moves him down", () => {
		const view = panBy({ ...HOME, zoom: 2 }, 40, 40, 400);
		expect(view.panX).toBeLessThan(0);
		expect(view.panY).toBeGreaterThan(0);
	});

	test("a drag moves less of the view when zoomed in", () => {
		const far = panBy({ ...HOME, zoom: 1 }, 10, 0, 1000);
		const near = panBy({ ...HOME, zoom: 2 }, 10, 0, 1000);
		expect(Math.abs(near.panX)).toBeLessThan(Math.abs(far.panX));
	});

	test("he never leaves the view: pan is held to the zoom's limit", () => {
		const view = panBy({ ...HOME, zoom: 3 }, -100_000, 100_000, 400);
		expect(view.panX).toBe(panLimit(3));
		expect(view.panY).toBe(panLimit(3));
		// Stepping back out pulls him back toward the middle.
		const out = clampView({ ...view, zoom: 1 });
		expect(out.panX).toBeCloseTo(panLimit(1));
		expect(panLimit(1)).toBeLessThan(panLimit(3));
	});
});
