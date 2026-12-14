// A map's nav mesh (tf/maps/<map>.nav): the rectangles the game's bots walk
// on, so the ground truth of where a match is played. The radar bake
// (bake.ts) starts its fill on them and keeps only the floors near them:
// without it the fill starts where the lobby's cameras stand, and those
// stand outside the map as often as inside (the desert past Upward's
// cliffs was drawn as play space).
//
// Reads the nav file format of TF2 (version 16, the TF sub version 2);
// older versions that differ only in the parts skipped here read too.

import { distances } from "./far";
import { type Grid, STEP } from "./grid";
import { besides, type Point, walk } from "./reach";

/** How far from the nav mesh a floor still counts as played on, in HU:
 * nav areas stop a little short of walls and ledges. */
const NEAR_NAV = 72;

/** One nav area from above, in HU: its box and its middle height. */
export interface NavArea {
	id: number;
	maxX: number;
	maxY: number;
	minX: number;
	minY: number;
	/** The areas a bot walks, jumps or drops to from this one. */
	next: readonly number[];
	z: number;
}

const MAGIC = 0xfe_ed_fa_ce;

class Reader {
	at = 0;
	readonly view: DataView;

	constructor(bytes: Uint8Array) {
		this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	}

	u8(): number {
		this.at += 1;
		return this.view.getUint8(this.at - 1);
	}

	u16(): number {
		this.at += 2;
		return this.view.getUint16(this.at - 2, true);
	}

	u32(): number {
		this.at += 4;
		return this.view.getUint32(this.at - 4, true);
	}

	f32(): number {
		this.at += 4;
		return this.view.getFloat32(this.at - 4, true);
	}

	skip(bytes: number): void {
		this.at += bytes;
	}
}

/** The bytes of an area's attribute flags, by file version. */
function flagBytes(version: number): number {
	if (version <= 8) {
		return 1;
	}
	return version <= 12 ? 2 : 4;
}

/** Reads one area and leaves the reader on the next. */
function readArea(file: Reader, version: number, sub: number): NavArea {
	const id = file.u32();
	file.skip(flagBytes(version));
	const nw = [file.f32(), file.f32(), file.f32()] as const;
	const se = [file.f32(), file.f32(), file.f32()] as const;
	const neZ = file.f32();
	const swZ = file.f32();
	// The areas next to it, on each of its four sides.
	const next: number[] = [];
	for (let side = 0; side < 4; side += 1) {
		for (let count = file.u32(); count > 0; count -= 1) {
			next.push(file.u32());
		}
	}
	// Hiding spots: an id, a place, a flag.
	file.skip(file.u8() * 17);
	if (version < 15) {
		// Approach areas, gone since.
		file.skip(file.u8() * 14);
	}
	// Encounter paths, each with its spots.
	for (let paths = file.u32(); paths > 0; paths -= 1) {
		file.skip(10);
		file.skip(file.u8() * 5);
	}
	// Its place name.
	file.skip(2);
	// Ladders up and down.
	for (let way = 0; way < 2; way += 1) {
		file.skip(file.u32() * 4);
	}
	// When each team gets here at the earliest.
	file.skip(8);
	if (version >= 11) {
		// The light on its corners.
		file.skip(16);
	}
	if (version >= 16) {
		// The areas seen from it, then the one it takes them from.
		file.skip(file.u32() * 5);
		file.skip(4);
	}
	if (sub >= 1) {
		// TF2's own flags (spawn room, sentry spot and so on).
		file.skip(4);
	}
	return {
		id,
		maxX: Math.max(nw[0], se[0]),
		maxY: Math.max(nw[1], se[1]),
		minX: Math.min(nw[0], se[0]),
		minY: Math.min(nw[1], se[1]),
		next,
		z: (nw[2] + se[2] + neZ + swZ) / 4,
	};
}

/** The areas of a nav file. Throws when the file is not one this reads. */
export function readNav(bytes: Uint8Array): NavArea[] {
	const file = new Reader(bytes);
	if (file.u32() !== MAGIC) {
		throw new Error("not a nav file");
	}
	const version = file.u32();
	const sub = version >= 10 ? file.u32() : 0;
	if (version < 5 || version > 16) {
		throw new Error(`nav version ${version} is not read`);
	}
	// The size of the map file it was made for.
	file.skip(4);
	if (version >= 14) {
		// Whether it was analysed.
		file.skip(1);
	}
	for (let places = file.u16(); places > 0; places -= 1) {
		file.skip(file.u16());
	}
	if (version > 11) {
		// Whether some areas have no place name.
		file.skip(1);
	}
	const count = file.u32();
	const areas: NavArea[] = [];
	for (let i = 0; i < count; i += 1) {
		areas.push(readArea(file, version, sub));
	}
	// What follows the areas is the ladders, 60 bytes each: when that does
	// not end the file, an area was read wrong.
	const ladders = file.u32();
	if (file.at + ladders * 60 !== bytes.byteLength) {
		throw new Error("the nav file's areas do not add up");
	}
	return areas;
}

/** The cells within NEAR_NAV of the nav mesh, and a point on each of its
 * areas for the fill to start at. Areas apart from the rest that make up
 * less than `speck` of the largest patch (a stray one out in the skybox)
 * are left out. */
export function navCells(
	grid: Grid,
	nav: readonly NavArea[],
	speck: number
): { near: Uint8Array; seeds: Point[] } {
	const on = new Uint8Array(grid.columns * grid.rows);
	const column = (x: number) =>
		Math.min(
			grid.columns - 1,
			Math.max(0, Math.floor((x - grid.x0) / grid.cell))
		);
	const row = (y: number) =>
		Math.min(grid.rows - 1, Math.max(0, Math.floor((grid.y0 - y) / grid.cell)));
	const inside = nav.filter(
		(area) =>
			area.maxX >= grid.x0 &&
			area.minX <= grid.x0 + grid.columns * grid.cell &&
			area.minY <= grid.y0 &&
			area.maxY >= grid.y0 - grid.rows * grid.cell
	);
	for (const area of inside) {
		const c0 = column(area.minX);
		const c1 = column(area.maxX);
		const r1 = row(area.minY);
		for (let r = row(area.maxY); r <= r1; r += 1) {
			on.fill(1, r * grid.columns + c0, r * grid.columns + c1 + 1);
		}
	}
	const reach = NEAR_NAV / grid.cell;
	const near = Uint8Array.from(
		distances((i) => on[i] === 1, grid.columns, grid.rows),
		(far) => (far <= reach ? 1 : 0)
	);
	const label = new Int32Array(near.length).fill(-1);
	const sizes: number[] = [];
	for (let start = 0; start < near.length; start += 1) {
		if (near[start] && (label[start] as number) < 0) {
			const id = sizes.length;
			sizes.push(
				walk([start], label, id, (i) =>
					[...besides(grid, i)].filter((n) => near[n])
				)
			);
		}
	}
	const keep = sizes.reduce((most, size) => Math.max(most, size), 0) * speck;
	for (let i = 0; i < near.length; i += 1) {
		if (near[i] && (sizes[label[i] as number] as number) < keep) {
			near[i] = 0;
		}
	}
	const seeds = inside
		.map(
			(area): Point => [
				(area.minX + area.maxX) / 2,
				(area.minY + area.maxY) / 2,
				area.z + STEP,
			]
		)
		.filter((seed) => near[row(seed[1]) * grid.columns + column(seed[0])]);
	return { near, seeds };
}
