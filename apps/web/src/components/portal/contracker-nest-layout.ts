// Where the folders and nodes of one ConTracker screen sit
// (contracker-nest.tsx), for a folder from contracker-folders.ts: a chain of
// contracts, a scatter of folders, or both, as on the game's campaign maps
// where folders hang off the chain on dashed lines. No markup.
//
// The game places each map's nodes by hand: they stand at uneven heights,
// the lines between them run at angles, wind back and branch, and no two
// screens look alike. So do these: a hand-placed plan for each count, turned
// left for right on some screens, checked in contracker-nest-layout.test.ts
// against the card's narrow map, the open map and a phone's.

import type { MapSpot } from "./contracker-map";

/** Where one screen's nodes and folders sit, in percent of the map, the lines
 * that join the nodes (each chain is one line through its nodes, in order;
 * a branch starts on a node of another chain) and the dashed lines from a
 * folder to the node it hangs off. A folder's spot is the middle of its icon;
 * its words run to the right of it. */
export interface NestLayout {
	chains: readonly (readonly MapSpot[])[];
	dashes: readonly { from: MapSpot; to: MapSpot }[];
	folders: readonly MapSpot[];
	nodes: readonly MapSpot[];
}

type Point = readonly [x: number, y: number];

/** A hand-placed map: its nodes, in the order the contracts take them, as
 * "x,y" pairs, and its lines, each a run through nodes by index, split by
 * commas. */
interface Plan {
	lines: string;
	nodes: string;
}

/** Contracts alone, by count. Up to five they run as one line that winds
 * (a class's five ranks open in that order); six split and meet again, as
 * Pyroland's map does; from seven the line winds and branches. No two links
 * run parallel or level and few nodes share a height: each spot was nudged
 * off a lattice until the screen looked placed by hand, and the test checks
 * that every name and line still keeps clear. */
const CHAINS: Readonly<Record<number, Plan>> = {
	1: { lines: "0", nodes: "50,42" },
	2: { lines: "0 1", nodes: "28,30 72,58" },
	3: { lines: "0 1 2", nodes: "14,58 46,26 84,46" },
	4: { lines: "0 1 2 3", nodes: "11,62 33,28 64,44 88,18" },
	5: { lines: "0 1 2 3 4", nodes: "10,46 32,18 58,36 88,20 70,76" },
	6: {
		lines: "0 1 2 3 4, 0 5 4",
		nodes: "86,40 58,76 26,70 10,34 40,14 64,32",
	},
	7: {
		lines: "0 1 2 3 4, 1 5 6",
		nodes: "9,20 34,31 13,58 32,72 61,64 65,15 89,39",
	},
	8: {
		lines: "0 1 2 3 4 5, 2 7 6",
		nodes: "7,42 35,18 59,40 87,21 89,59 53,68 13,81 39,50",
	},
	9: {
		lines: "0 1 2 3 4, 2 5 6 7, 5 8",
		nodes: "7,14 40,29 12,46 45,72 10,80 66,55 83,17 64,11 89,69",
	},
	10: {
		lines: "0 1 2 3, 0 4 5 6 7, 4 8 9 2",
		nodes: "19,21 39,13 70,29 91,16 34,40 11,58 36,75 65,80 61,49 86,43",
	},
	11: {
		lines: "0 1 2 3 4 5 6 7, 1 8 9 10",
		nodes: "8,13 33,21 13,42 35,53 11,70 31,83 64,77 92,87 62,11 82,28 68,47",
	},
	12: {
		lines: "0 1 2 3 4 5 6 7, 1 8 9 10 11 6",
		nodes:
			"14,11 38,16 19,41 43,53 17,74 37,87 62,79 85,87 64,11 85,28 71,43 92,60",
	},
};

/** Folders alone, by count: scattered at uneven heights, clear of each
 * other's words on a wide screen and of each other's icons on a phone. */
const FOLDERS: Readonly<Record<number, string>> = {
	1: "34,46",
	2: "12,30 52,62",
	3: "8,24 44,64 70,20",
	4: "6,30 46,16 34,70 72,54",
	5: "6,22 40,14 70,30 18,74 48,68",
	6: "5,18 38,28 70,14 14,62 46,80 72,52",
	7: "14,14 54,14 4,50 36,50 70,50 22,86 58,86",
	8: "4,14 38,14 72,14 21,50 55,50 8,86 40,86 73,86",
	9: "4,14 38,14 72,14 14,50 44,50 74,50 3.5,86 34,86 66,86",
};

/** "x,y x,y" as points. */
function points(text: string): Point[] {
	return text.split(" ").map((pair): Point => {
		const [x = 0, y = 0] = pair.split(",").map(Number);
		return [x, y];
	});
}

/** "0 1 2, 1 3" as runs of node indices. */
function runs(text: string): number[][] {
	return text.split(", ").map((run) => run.split(" ").map(Number));
}

/** The narrow map beside the card, in the device's widths (cqi), where the
 * names are tightest: a name hangs this far below or above its node's middle
 * and is this wide either side of it. */
const MAP_W = 43.46;
const MAP_H = 31.85;
const NAME_FROM = 3.2;
const NAME_TO = 5.6;
const NAME_HALF = 5.2;

/** True when the line from `a` to `b` passes through the name box that runs
 * from `top` to `bottom` under (or over) `a`, in cqi from its middle. */
function crosses(a: Point, b: Point, top: number, bottom: number): boolean {
	const dx = ((b[0] - a[0]) * MAP_W) / 100;
	const dy = ((b[1] - a[1]) * MAP_H) / 100;
	for (let step = 1; step <= 40; step += 1) {
		const x = (dx * step) / 40;
		const y = (dy * step) / 40;
		if (Math.abs(x) <= NAME_HALF && y >= top && y <= bottom) {
			return true;
		}
	}
	return false;
}

/** A node wears its name below it, or above where a line leaves it
 * downwards through the name and none leaves upwards through the other. */
function nameAbove(node: Point, links: readonly Point[]): boolean {
	const below = links.some((to) => crosses(node, to, NAME_FROM, NAME_TO));
	const above = links.some((to) => crosses(node, to, -NAME_TO, -NAME_FROM));
	return below && !above;
}

/** A plan read out: its nodes' spots and its lines' runs. */
interface Placed {
	lines: number[][];
	nodes: Point[];
}

/** Every line's ends, by node. */
function neighbours(plan: Placed): Point[][] {
	const near: Point[][] = plan.nodes.map(() => []);
	for (const line of plan.lines) {
		line.forEach((index, step) => {
			for (const other of [line[step - 1], line[step + 1]]) {
				const to = other === undefined ? undefined : plan.nodes[other];
				if (to) {
					near[index]?.push(to);
				}
			}
		});
	}
	return near;
}

/** A spread for counts no plan covers: rows across the glass. */
function rows(
	count: number,
	columns: number,
	from: number,
	to: number
): Point[] {
	const lines = Math.ceil(count / columns);
	return Array.from({ length: count }, (_, index): Point => {
		const line = Math.floor(index / columns);
		const column = index % columns;
		return [
			from + ((to - from) * column) / Math.max(columns - 1, 1),
			lines === 1 ? 50 : 14 + (72 * line) / (lines - 1),
		];
	});
}

function chainPlan(count: number): Placed {
	const plan = CHAINS[count];
	return plan
		? { lines: runs(plan.lines), nodes: points(plan.nodes) }
		: {
				lines: [Array.from({ length: count }, (_, index) => index)],
				nodes: rows(count, 4, 10, 90),
			};
}

function spots(plan: Placed, flip: boolean): MapSpot[] {
	const near = neighbours(plan);
	return plan.nodes.map((point, index): MapSpot => {
		const x = flip ? 100 - point[0] : point[0];
		const links = (near[index] ?? []).map(
			(to): Point => [flip ? 100 - to[0] : to[0], to[1]]
		);
		return nameAbove([x, point[1]], links)
			? { name: "above", x, y: point[1] }
			: { x, y: point[1] };
	});
}

/** A screen's turn of its plan: half the screens show theirs the other way
 * round, by their path, so two folders of the same size differ. */
export function screenFlip(path: readonly string[]): boolean {
	let hash = 0;
	for (const char of path.join("/")) {
		hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 1_000_003;
	}
	return hash % 2 === 1;
}

/** Contracts and folders on one screen, by "contracts,folders": the chain
 * on the left, the folders stepping down beside it at uneven spots, where
 * their words fit the narrow map beside the card. Each dash reaches its
 * folder level or from above, clear of the words a phone puts under it. */
const MIXED: Readonly<Record<string, { folders: string; nodes: string }>> = {
	"2,3": { folders: "48,14 58,50 46,86", nodes: "14,14 10,82" },
};

/** Contracts and folders on one screen, as on the game's campaign maps: the
 * chain winds down the left and the folders hang off it on the right, each
 * on a dashed line from the node nearest to it. */
function mixed(contracts: number, folders: number): NestLayout {
	const plan = MIXED[`${contracts},${folders}`];
	const chain: Placed = {
		lines: [Array.from({ length: contracts }, (_, index) => index)],
		nodes: plan
			? points(plan.nodes)
			: Array.from({ length: contracts }, (_, index): Point => {
					const y = contracts === 1 ? 46 : 24 + (52 * index) / (contracts - 1);
					return [index % 2 === 0 ? 14 : 32, y + (index % 3) * 3];
				}),
	};
	const places: MapSpot[] = plan
		? points(plan.folders).map(([x, y]) => ({ x, y }))
		: folderColumn(folders);
	const plain = chain.nodes.map(([x, y]): MapSpot => ({ x, y }));
	const near = (spot: MapSpot) =>
		plain.reduce((best, node) =>
			Math.hypot(node.x - spot.x, node.y - spot.y) <
			Math.hypot(best.x - spot.x, best.y - spot.y)
				? node
				: best
		);
	// A name keeps clear of the dashed lines too: they count as links.
	const withDashes = neighbours(chain).map((links, index) => [
		...links,
		...places
			.filter((spot) => near(spot) === plain[index])
			.map((spot): Point => [spot.x, spot.y]),
	]);
	const nodes = chain.nodes.map(
		([x, y], index): MapSpot =>
			nameAbove([x, y], withDashes[index] ?? [])
				? { name: "above", x, y }
				: { x, y }
	);
	return {
		chains: [nodes],
		dashes: places.flatMap((spot) => {
			const from = nodes[plain.indexOf(near(spot))];
			return from ? [{ from, to: spot }] : [];
		}),
		folders: places,
		nodes,
	};
}

/** The folders beside a chain: one staggered column right of it. */
function folderColumn(count: number): MapSpot[] {
	return Array.from(
		{ length: count },
		(_, index): MapSpot => ({
			x: [56, 48, 58][index % 3] ?? 56,
			y: count === 1 ? 46 : 14 + (72 * index) / (count - 1),
		})
	);
}

export function nestLayout(
	contracts: number,
	folders: number,
	flip = false
): NestLayout {
	if (folders === 0) {
		const plan = chainPlan(contracts);
		const nodes = spots(plan, flip);
		const chains = plan.lines.map((line) =>
			line.flatMap((index) => nodes[index] ?? [])
		);
		return {
			chains: contracts > 0 ? chains : [],
			dashes: [],
			folders: [],
			nodes,
		};
	}
	if (contracts === 0) {
		const plan = FOLDERS[folders];
		const places = plan ? points(plan) : rows(folders, 3, 4, 70);
		return {
			chains: [],
			dashes: [],
			// Turned, a folder's words still run right: the spots mirror inside
			// the room the words leave.
			folders: places.map(([x, y]) => ({ x: flip ? 77.5 - x : x, y })),
			nodes: [],
		};
	}
	return mixed(contracts, folders);
}
