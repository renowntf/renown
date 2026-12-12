import { describe, expect, test } from "bun:test";

import type { MapSpot } from "./contracker-map";
import { nestLayout, screenFlip } from "./contracker-nest-layout";

// The glass a screen's map fills, in the device's widths (cqi): the narrow
// map beside the card, the open map with no card, and a phone's, where the
// discs are larger and wear no names.
const MODES = [
	{ disc: 2.7, h: 31.85, label: "card", names: true, w: 43.46 },
	{ disc: 2.7, h: 31.85, label: "open", names: true, w: 75.44 },
	{ disc: 3.85, h: 36.54, label: "phone", names: false, w: 73.8 },
] as const;
type Mode = (typeof MODES)[number];

interface Box {
	bottom: number;
	left: number;
	right: number;
	top: number;
}

/** A node's name: up to two lines, under its disc or over it. */
function nameBox(spot: MapSpot, mode: Mode): Box {
	const x = (spot.x * mode.w) / 100;
	const y = (spot.y * mode.h) / 100;
	const [from, to] = spot.name === "above" ? [-5.6, -3.2] : [3.2, 5.6];
	return { bottom: y + to, left: x - 5.2, right: x + 5.2, top: y + from };
}

function overlap(a: Box, b: Box): boolean {
	return (
		a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
	);
}

function inBox(x: number, y: number, box: Box): boolean {
	return x > box.left && x < box.right && y > box.top && y < box.bottom;
}

/** What a screen of contracts gets wrong on one map: discs that touch, names
 * that run into each other or into a disc, and lines through a disc or a
 * name. */
function faults(
	nodes: readonly MapSpot[],
	chains: readonly (readonly MapSpot[])[],
	mode: Mode
): string[] {
	const found: string[] = [];
	const at = (spot: MapSpot) =>
		[(spot.x * mode.w) / 100, (spot.y * mode.h) / 100] as const;
	const names = nodes.map((spot) => nameBox(spot, mode));
	nodes.forEach((a, i) => {
		const [ax, ay] = at(a);
		if (
			ax < mode.disc ||
			ax > mode.w - mode.disc ||
			ay < mode.disc ||
			ay > mode.h - mode.disc
		) {
			found.push(`node ${i} off the map`);
		}
		nodes.forEach((b, j) => {
			if (j <= i) {
				return;
			}
			const [bx, by] = at(b);
			if (Math.hypot(ax - bx, ay - by) < mode.disc * 2 + 0.8) {
				found.push(`discs ${i} and ${j} touch`);
			}
			if (mode.names && overlap(names[i] as Box, names[j] as Box)) {
				found.push(`names ${i} and ${j} touch`);
			}
		});
		if (!mode.names) {
			return;
		}
		const name = names[i] as Box;
		if (name.top < -1.5 || name.bottom > mode.h + 2) {
			found.push(`name ${i} off the map`);
		}
		nodes.forEach((b, j) => {
			const [bx, by] = at(b);
			const disc = {
				bottom: by + mode.disc,
				left: bx - mode.disc,
				right: bx + mode.disc,
				top: by - mode.disc,
			};
			if (j !== i && overlap(name, disc)) {
				found.push(`name ${i} on disc ${j}`);
			}
		});
	});
	for (const chain of chains) {
		chain.slice(1).forEach((to, step) => {
			const from = chain[step] as MapSpot;
			const [fx, fy] = at(from);
			const [tx, ty] = at(to);
			for (let k = 0; k <= 60; k += 1) {
				const x = fx + ((tx - fx) * k) / 60;
				const y = fy + ((ty - fy) * k) / 60;
				nodes.forEach((node, n) => {
					const [nx, ny] = at(node);
					const own = node === from || node === to;
					if (!own && Math.hypot(nx - x, ny - y) < mode.disc + 0.5) {
						found.push(
							`line ${nodes.indexOf(from)}-${nodes.indexOf(to)} on disc ${n}`
						);
					}
					if (mode.names && inBox(x, y, names[n] as Box)) {
						found.push(
							`line ${nodes.indexOf(from)}-${nodes.indexOf(to)} on name ${n}`
						);
					}
				});
			}
		});
	}
	return [...new Set(found)];
}

describe("a screen of contracts", () => {
	test("its nodes, names and lines stay clear of each other on every map", () => {
		const all: string[] = [];
		for (let count = 1; count <= 12; count += 1) {
			for (const flip of [false, true]) {
				const { chains, nodes } = nestLayout(count, 0, flip);
				for (const mode of MODES) {
					for (const fault of faults(nodes, chains, mode)) {
						all.push(
							`${count}${flip ? " turned" : ""} ${mode.label}: ${fault}`
						);
					}
				}
			}
		}
		expect(all).toEqual([]);
	});

	test("its lines run through every node, a branch from a node on the map", () => {
		for (let count = 1; count <= 12; count += 1) {
			const { chains, nodes } = nestLayout(count, 0);
			expect(new Set(chains.flat())).toEqual(new Set(nodes));
		}
	});

	test("its nodes do not stand in rows: few share a height", () => {
		for (let count = 4; count <= 12; count += 1) {
			const { nodes } = nestLayout(count, 0);
			const heights = new Set(nodes.map((spot) => spot.y));
			expect(heights.size).toBeGreaterThan(count / 3);
			const xs = new Set(nodes.map((spot) => spot.x));
			expect(xs.size).toBeGreaterThan(1);
		}
	});

	test("half the screens turn their map the other way round", () => {
		const turned = nestLayout(5, 0, true).nodes.map((spot) => spot.x);
		const plain = nestLayout(5, 0).nodes.map((spot) => spot.x);
		expect(turned).toEqual(plain.map((x) => 100 - x));
		const flips = [
			"offense",
			"support",
			"defense",
			"scout",
			"medic",
			"spy",
		].map((name) => screenFlip(["season_1", name]));
		expect(flips).toContain(true);
		expect(flips).toContain(false);
	});
});

describe("a screen of contracts and folders", () => {
	test("its names keep clear of the lines and of the folders", () => {
		const { chains, dashes, folders, nodes } = nestLayout(2, 3);
		const lines = [...chains, ...dashes.map((dash) => [dash.from, dash.to])];
		const all: string[] = [];
		for (const mode of MODES) {
			all.push(...faults(nodes, lines, mode).map((f) => `${mode.label}: ${f}`));
			if (!mode.names) {
				continue;
			}
			// A folder's icon, 5.2 wide, may not sit on a node's name.
			for (const [i, folder] of folders.entries()) {
				const icon = {
					bottom: (folder.y * mode.h) / 100 + 2.6,
					left: (folder.x * mode.w) / 100 - 2.6,
					right: (folder.x * mode.w) / 100 + 2.6,
					top: (folder.y * mode.h) / 100 - 2.6,
				};
				for (const [n, node] of nodes.entries()) {
					if (overlap(icon, nameBox(node, mode))) {
						all.push(`${mode.label}: folder ${i} on name ${n}`);
					}
				}
			}
		}
		expect(all).toEqual([]);
	});

	test("its dashes keep clear of every folder's words", () => {
		const { dashes, folders } = nestLayout(2, 3);
		const all: string[] = [];
		for (const mode of MODES) {
			// Beside the icon on a wide device; on a phone, under the spot, as
			// the icon and words stand centred on it.
			const words = folders.map((folder) => {
				const x = (folder.x * mode.w) / 100;
				const y = (folder.y * mode.h) / 100;
				return mode.names
					? { bottom: y + 2.6, left: x + 3.7, right: x + 18, top: y - 2.8 }
					: { bottom: y + 6, left: x - 7.5, right: x + 7.5, top: y + 0.2 };
			});
			for (const { from, to } of dashes) {
				for (let k = 0; k <= 60; k += 1) {
					const x = ((from.x + ((to.x - from.x) * k) / 60) * mode.w) / 100;
					const y = ((from.y + ((to.y - from.y) * k) / 60) * mode.h) / 100;
					for (const [i, box] of words.entries()) {
						if (inBox(x, y, box)) {
							all.push(`${mode.label}: a dash on folder ${i}'s words`);
						}
					}
				}
			}
		}
		expect([...new Set(all)]).toEqual([]);
	});

	test("its folders stand at uneven spots, not in a column", () => {
		const { folders } = nestLayout(2, 3);
		expect(new Set(folders.map((spot) => spot.x)).size).toBe(3);
	});
});

describe("a screen of folders", () => {
	test("its folders keep clear of each other's words and icons", () => {
		const all: string[] = [];
		for (let count = 1; count <= 9; count += 1) {
			for (const flip of [false, true]) {
				const { folders } = nestLayout(0, count, flip);
				folders.forEach((a, i) => {
					if (a.x < 3.4 || a.x > 74 || a.y < 14 || a.y > 86) {
						all.push(`${count} ${flip}: folder ${i} off the map`);
					}
					folders.forEach((b, j) => {
						const dx = Math.abs(a.x - b.x);
						const dy = Math.abs(a.y - b.y);
						if (j > i && dx < 29.3 && dy < 26.7) {
							all.push(`${count} ${flip}: folders ${i} and ${j} touch wide`);
						}
						if (j > i && dx < 19.7 && dy < 35.6) {
							all.push(
								`${count} ${flip}: folders ${i} and ${j} touch on a phone`
							);
						}
					});
				});
			}
		}
		expect(all).toEqual([]);
	});
});
