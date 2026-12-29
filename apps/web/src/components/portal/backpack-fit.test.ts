import { describe, expect, test } from "bun:test";

import {
	PACK_COLS,
	PACK_GAP,
	PACK_PAGER_ROOM,
	PACK_ROWS,
	packColumns,
	packRoom,
} from "./backpack-fit";

function slotSides(width: number, height: number, cols: number) {
	return {
		tall: (height - PACK_GAP * (PACK_ROWS - 1)) / PACK_ROWS,
		wide: (width - PACK_GAP * (cols - 1)) / cols,
	};
}

describe("packColumns", () => {
	test("ten across when the backpack does not fill the window", () => {
		expect(packColumns({ fills: false, height: 900, width: 3000 })).toBe(
			PACK_COLS
		);
	});

	test("ten across before the grid is laid out", () => {
		expect(packColumns({ fills: true, height: 0, width: 0 })).toBe(PACK_COLS);
	});

	test("a 16:9 window keeps TF2's ten by five", () => {
		expect(packColumns({ fills: true, height: 1000, width: 2100 })).toBe(10);
		expect(packColumns({ fills: true, height: 540, width: 1020 })).toBe(10);
	});

	test("a very wide window adds columns so slots stay about square", () => {
		const width = 3000;
		const height = 1000;
		const cols = packColumns({ fills: true, height, width });
		expect(cols).toBeGreaterThan(PACK_COLS);
		const { tall, wide } = slotSides(width, height, cols);
		expect(wide).toBeGreaterThanOrEqual(tall);
		expect(wide / tall).toBeLessThan(1.15);
	});

	test("a strip that comes and goes above keeps the columns", () => {
		// #319: at 1440 by 900 a 44px strip took ten columns to eleven and back.
		const width = 1060;
		const calm = packColumns({ fills: true, height: 503, width }, PACK_COLS);
		expect(calm).toBe(PACK_COLS);
		expect(packColumns({ fills: true, height: 459, width })).toBe(11);
		expect(packColumns({ fills: true, height: 459, width }, calm)).toBe(calm);
	});

	test("a window made much wider still adds columns", () => {
		expect(
			packColumns({ fills: true, height: 1000, width: 3000 }, PACK_COLS)
		).toBeGreaterThan(PACK_COLS);
	});
});

describe("packRoom", () => {
	// #317: 63 items on a wide window. Measured on the grid alone, the columns
	// flipped every frame: with the page buttons the grid was short, 13
	// columns fit 65 slots, the buttons went, the grid grew, 12 columns fit
	// 60 slots, and the buttons came back.
	const pages = { clientHeight: 700, clientWidth: 1800 };
	const items = 63;

	function columnsSeen(measure: (pager: boolean) => number): Set<number> {
		const seen = new Set<number>();
		let pager = false;
		for (let frame = 0; frame < 6; frame += 1) {
			const cols = packColumns({
				fills: true,
				height: measure(pager),
				width: pages.clientWidth,
			});
			seen.add(cols);
			pager = items > cols * PACK_ROWS;
		}
		return seen;
	}

	test("the grid alone flickers, as in the clip", () => {
		const grid = (pager: boolean) =>
			pages.clientHeight - (pager ? PACK_PAGER_ROOM : 0);
		expect(columnsSeen(grid).size).toBe(2);
	});

	test("the column of pages keeps one count, buttons or not", () => {
		const room = () => packRoom(pages, true).height;
		expect(columnsSeen(room).size).toBe(1);
	});

	test("nothing to measure before the page is laid out", () => {
		expect(packRoom(null, true)).toEqual({ fills: true, height: 0, width: 0 });
	});
});
