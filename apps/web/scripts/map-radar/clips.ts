// Player clip brushes in the radar bake (bake.ts): the invisible walls the
// 3D map does not draw (tools/map3d/clips.py reads them from the .bsp).

import { type Floors, type Grid, HEAD, LAYERS, STEP } from "./grid";

/** A player clip brush: its planes, [nx, ny, nz, dist] each; a point is
 * inside when n . p <= dist for every one. */
export type ClipBrush = readonly (readonly [number, number, number, number])[];

/** The box of a brush from its axial planes (every brush has six). */
function brushBox(
	brush: ClipBrush
): [number, number, number, number, number, number] {
	const box = [-1e5, 1e5, -1e5, 1e5, -1e5, 1e5];
	for (const [nx, ny, nz, dist] of brush) {
		const axis = [nx, ny, nz].findIndex((n) => Math.abs(n) === 1);
		const sign = [nx, ny, nz][axis];
		if (axis >= 0 && sign !== undefined) {
			// n . p <= dist: p <= dist along +axis, p >= -dist along -axis.
			if (sign > 0) {
				box[axis * 2 + 1] = Math.min(box[axis * 2 + 1] as number, dist);
			} else {
				box[axis * 2] = Math.max(box[axis * 2] as number, -dist);
			}
		}
	}
	return box as [number, number, number, number, number, number];
}

/** Whether a brush reaches into the square of side 2 * half around (x, y)
 * at height z. */
function inBrush(
	brush: ClipBrush,
	x: number,
	y: number,
	z: number,
	half: number
): boolean {
	return brush.every(
		([nx, ny, nz, dist]) =>
			nx * x + ny * y + nz * z - dist <= (Math.abs(nx) + Math.abs(ny)) * half
	);
}

/** Marks each floor of a cell a brush stands in between knees and head. */
function clipCell(
	brush: ClipBrush,
	floors: Floors,
	cell: number,
	[x, y, half]: readonly [number, number, number]
): void {
	for (let k = 0; k < (floors.count[cell] as number); k += 1) {
		const h = floors.heights[cell * LAYERS + k] as number;
		const heights = [h + STEP + 1, h + (STEP + HEAD) / 2, h + HEAD - 1];
		if (heights.some((z) => inBrush(brush, x, y, z, half))) {
			floors.blocked[cell * LAYERS + k] = 1;
		}
	}
}

/** Marks each floor a player clip brush stands on between knees and head:
 * the cell's square is tested, so a thin clip wall is never missed. */
export function markClips(
	clips: readonly ClipBrush[],
	grid: Grid,
	floors: Floors
): void {
	const half = grid.cell / 2;
	for (const brush of clips) {
		const [x0, x1, y0, y1] = brushBox(brush);
		const c0 = Math.max(0, Math.floor((x0 - grid.x0) / grid.cell));
		const c1 = Math.min(
			grid.columns - 1,
			Math.floor((x1 - grid.x0) / grid.cell)
		);
		const r0 = Math.max(0, Math.floor((grid.y0 - y1) / grid.cell));
		const r1 = Math.min(grid.rows - 1, Math.floor((grid.y0 - y0) / grid.cell));
		for (let r = r0; r <= r1; r += 1) {
			const y = grid.y0 - (r + 0.5) * grid.cell;
			for (let c = c0; c <= c1; c += 1) {
				const x = grid.x0 + (c + 0.5) * grid.cell;
				clipCell(brush, floors, r * grid.columns + c, [x, y, half]);
			}
		}
	}
}
