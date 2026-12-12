import { describe, expect, test } from "bun:test";

import { PACK_COLS, PACK_GAP, PACK_ROWS, packColumns } from "./backpack-fit";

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
});
