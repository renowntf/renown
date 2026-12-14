// How far each cell of a grid is from the nearest marked one: what rounds
// the play space off around a nav mesh (nav.ts) and fades a map's overview
// out around it (map-overview/finish.ts).

const DIAGONAL = Math.SQRT2;

/** The distance in cells, for each cell of a grid, to the nearest one that
 * `marked` says yes to: two sweeps that carry it on from the cells before. */
export function distances(
	marked: (index: number) => boolean,
	columns: number,
	rows: number
): Float32Array {
	const far = new Float32Array(columns * rows);
	const at = (c: number, r: number) =>
		c < 0 || r < 0 || c >= columns || r >= rows
			? Number.POSITIVE_INFINITY
			: (far[r * columns + c] as number);
	for (let r = 0; r < rows; r += 1) {
		for (let c = 0; c < columns; c += 1) {
			const i = r * columns + c;
			far[i] = marked(i)
				? 0
				: Math.min(
						at(c - 1, r) + 1,
						at(c, r - 1) + 1,
						at(c - 1, r - 1) + DIAGONAL,
						at(c + 1, r - 1) + DIAGONAL
					);
		}
	}
	for (let r = rows - 1; r >= 0; r -= 1) {
		for (let c = columns - 1; c >= 0; c -= 1) {
			const i = r * columns + c;
			far[i] = Math.min(
				far[i] as number,
				at(c + 1, r) + 1,
				at(c, r + 1) + 1,
				at(c + 1, r + 1) + DIAGONAL,
				at(c - 1, r + 1) + DIAGONAL
			);
		}
	}
	return far;
}
