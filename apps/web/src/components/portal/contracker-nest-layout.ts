// Where the folders and nodes of one ConTracker screen sit
// (contracker-nest.tsx), for a folder from contracker-folders.ts: a chain of
// contracts, a scatter of folders, or both, as on the game's campaign maps
// where folders hang off the chain on dashed lines. No markup.

import type { MapSpot } from "./contracker-map";

/** Where one screen's nodes and folders sit, in percent of the map, the lines
 * that join the nodes (each chain is one line through its nodes, in order)
 * and the dashed lines from a folder to the node it hangs off. A folder's
 * spot is the middle of its icon; its words run to the right of it. */
export interface NestLayout {
	chains: readonly (readonly MapSpot[])[];
	dashes: readonly { from: MapSpot; to: MapSpot }[];
	folders: readonly MapSpot[];
	nodes: readonly MapSpot[];
}

function spread(count: number, from: number, to: number): number[] {
	if (count <= 1) {
		return count === 1 ? [(from + to) / 2] : [];
	}
	return Array.from(
		{ length: count },
		(_, index) => from + ((to - from) * index) / (count - 1)
	);
}

/** A row of nodes at one height, kept in from the ends. */
function row(count: number, y: number): MapSpot[] {
	return spread(count, 22, 78).map((x) => ({ x, y }));
}

/** The contracts of one screen: a row for three or fewer, the orders map's
 * zigzag up to six, and for more a grid read row by row. Each row of the grid
 * is a line of its own: a line down to the next row would run through the
 * names under the nodes. */
function chainSpots(count: number): MapSpot[][] {
	if (count <= 3) {
		return [row(count, 50)];
	}
	if (count <= 6) {
		return [
			spread(count, 10, 90).map(
				(x, index): MapSpot =>
					index % 2 === 0 ? { name: "above", x, y: 36 } : { x, y: 66 }
			),
		];
	}
	const columns = count === 9 ? 3 : 4;
	const xs = columns === 3 ? [16, 50, 84] : [11, 37, 63, 89];
	const rows = Math.ceil(count / columns);
	const ys = rows === 2 ? [30, 70] : spread(rows, 16, 84);
	return ys.map((y, line) =>
		xs
			.slice(0, Math.min(columns, count - line * columns))
			.map((x): MapSpot => ({ x, y }))
	);
}

/** Folders in rows of three (two rows of two for four), a short last row
 * moved in between the columns, the way the game scatters its own. */
function folderSpots(count: number): MapSpot[] {
	const columns = count <= 2 || count === 4 ? 2 : 3;
	const rows = Math.ceil(count / columns);
	const ys = rows === 2 ? [27, 73] : spread(rows, 14, 86);
	const spots: MapSpot[] = [];
	for (let line = 0; line < rows; line += 1) {
		const held = Math.min(columns, count - line * columns);
		// Two in a row of three stand between its columns.
		const [from, to] = columns === 3 && held === 3 ? [5, 71] : [16, 56];
		for (const x of spread(held, from, to)) {
			spots.push({ x, y: ys[line] ?? 50 });
		}
	}
	return spots;
}

export function nestLayout(contracts: number, folders: number): NestLayout {
	if (folders === 0) {
		const chains = chainSpots(contracts);
		return { chains, dashes: [], folders: [], nodes: chains.flat() };
	}
	if (contracts === 0) {
		return { chains: [], dashes: [], folders: folderSpots(folders), nodes: [] };
	}
	// Both, as on the game's campaign maps: the chain runs down the left and
	// the folders hang off it on the right, each from the node nearest to it.
	// The nodes stand between the folders' rows, so the wedge from the picked
	// one to its card passes between the folders' words.
	const nodes = spread(contracts, 31, 68).map(
		(y, index): MapSpot => ({ x: index % 2 === 0 ? 18 : 26, y })
	);
	const spots = spread(folders, 12, 84).map((y): MapSpot => ({ x: 58, y }));
	const nearest = (spot: MapSpot) =>
		nodes.reduce((best, node) =>
			Math.abs(node.y - spot.y) < Math.abs(best.y - spot.y) ? node : best
		);
	return {
		chains: [nodes],
		dashes: spots.map((spot) => ({ from: nearest(spot), to: spot })),
		folders: spots,
		nodes,
	};
}
