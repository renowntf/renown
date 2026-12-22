import { describe, expect, test } from "bun:test";

import {
	artZoom,
	PAIR_HEIGHT,
	SHELF_GAP,
	shelfFit,
	TILE_HEIGHT,
	TILE_WIDTH,
} from "./store-fit";

describe("shelfFit", () => {
	test("a phone and a tablet keep their fixed pages", () => {
		const room = { fills: false, height: 0, width: 0 };
		expect(shelfFit({ ...room, screen: "phone" })).toEqual({
			cols: 2,
			rows: 4,
		});
		expect(shelfFit({ ...room, screen: "tablet" })).toEqual({
			cols: 4,
			rows: 3,
		});
	});

	test("before the panel is laid out, five by three", () => {
		expect(
			shelfFit({ fills: true, height: 0, screen: "desktop", width: 0 })
		).toEqual({ cols: 5, rows: 3 });
	});

	test("a wide, tall window gets more tiles across and down", () => {
		const fit = shelfFit({
			fills: true,
			height: 900,
			screen: "desktop",
			width: 2380,
		});
		expect(fit.cols).toBe(
			Math.floor((2380 + SHELF_GAP) / (TILE_WIDTH + SHELF_GAP))
		);
		expect(fit.rows).toBe(
			Math.floor((900 + SHELF_GAP) / (TILE_HEIGHT + SHELF_GAP))
		);
		expect(fit.cols).toBeGreaterThan(5);
		expect(fit.rows).toBeGreaterThan(3);
	});

	test("every tile keeps at least its smallest size", () => {
		for (const width of [700, 1100, 1600, 2400]) {
			for (const height of [200, 450, 800]) {
				const fit = shelfFit({ fills: true, height, screen: "desktop", width });
				const tileWidth = (width - SHELF_GAP * (fit.cols - 1)) / fit.cols;
				const tileHeight = (height - SHELF_GAP * (fit.rows - 1)) / fit.rows;
				expect(tileWidth).toBeGreaterThanOrEqual(TILE_WIDTH);
				expect(tileHeight).toBeGreaterThanOrEqual(TILE_HEIGHT);
			}
		}
	});

	test("two rows wherever they nearly fit", () => {
		// The shelf of a 1440x900 window: 355 px, a few short of two full tiles.
		const room = { fills: true, screen: "desktop", width: 1344 } as const;
		expect(shelfFit({ ...room, height: 355 }).rows).toBe(2);
		expect(shelfFit({ ...room, height: PAIR_HEIGHT * 2 }).rows).toBe(1);
	});

	test("a window that does not fill keeps three rows", () => {
		expect(
			shelfFit({ fills: false, height: 1200, screen: "desktop", width: 1300 })
				.rows
		).toBe(3);
	});
});

describe("artZoom", () => {
	test("the picture grows with its tile, up to 60 percent of the width", () => {
		const room = { fills: true, screen: "desktop", width: 1344 } as const;
		const tall = artZoom({ ...room, height: 355 }, { cols: 6, rows: 1 });
		expect(tall).toBeCloseTo((211 * 0.6) / 64, 1);
		const low = artZoom({ ...room, height: 355 }, { cols: 6, rows: 2 });
		expect(low).toBeCloseTo((169.5 - 85) / 64, 1);
	});

	test("a phone goes by the width alone", () => {
		const room = { fills: false, height: 700, screen: "phone" } as const;
		expect(artZoom({ ...room, width: 340 }, { cols: 2, rows: 4 })).toBeCloseTo(
			1.55,
			1
		);
		expect(artZoom({ ...room, width: 0 }, { cols: 2, rows: 4 })).toBeNull();
	});
});
