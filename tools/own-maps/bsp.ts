// The numbers of a finished map of ours, against TF2's limits, and how much
// of it TF2 has to draw from a spot:
//   bun tools/own-maps/bsp.ts <map.bsp>
// Exits with 1 when a limit is passed, or a spot sees more than routes.ts
// allows. The layout is the Source SDK's public/bspfile.h, map version 20.
//
// "Drawn" is an upper limit from the map's own visibility table: everything in
// the parts of the map that can be seen from some point of the part the spot
// is in. It is no frame rate. That needs a TF2 client with a graphics card.

import { readFile } from "node:fs/promises";

import { overLimits, type Row, table } from "./limits";
import type { Vec } from "./solids";
import { standAt } from "./world/blocks";
import { Ground, STEP } from "./world/ground";
import { hills } from "./world/hills";
import { EYES } from "./world/map";
import { MEASURES, MOST_SEEN, WORLD_HALF } from "./world/routes";

const HEADER = 8;
const LUMP = { entities: 0, leafs: 10, nodes: 5, planes: 1, vis: 4 } as const;
const FACES_OF_LEAFS = 16;
const MODELS = 14;
const LEAF_BYTES = 32;
const OLD_LEAF_BYTES = 56;
const NODE_BYTES = 32;
const PLANE_BYTES = 20;
const SOLID = 1;
const SIXTEEN_MB = 16_777_216;

/** Lump, bytes for each thing in it, and how many TF2 takes. */
const KEPT: readonly (readonly [string, number, number, number])[] = [
	["brushes", 18, 12, 8192],
	["brush sides", 19, 8, 65_536],
	["planes", LUMP.planes, PLANE_BYTES, 65_536],
	["displacements", 26, 176, 2048],
	["brush models", MODELS, 48, 1024],
	["faces", 7, 56, 65_536],
	["corners", 3, 12, 65_536],
	["edges", 12, 4, 256_000],
	["texture placements", 6, 72, 12_288],
	["nodes", LUMP.nodes, NODE_BYTES, 65_536],
	["faces in leafs", FACES_OF_LEAFS, 2, 65_536],
	["brushes in leafs", 17, 2, 65_536],
	["bytes of light", 8, 1, SIXTEEN_MB],
	["bytes of light, HDR", 53, 1, SIXTEEN_MB],
	["bytes of visibility", LUMP.vis, 1, SIXTEEN_MB],
];

export interface View {
	/** Flat faces in the leafs that can be seen. */
	faces: number;
	label: string;
	/** The share of the map's open leafs that can be seen, 0 to 1. */
	share: number;
	/** Triangles of the ground tiles those leafs touch. */
	triangles: number;
}

const TILE = STEP * 8;
const TILE_TRIANGLES = 128;

export class Bsp {
	private readonly bytes: Buffer;

	constructor(bytes: Buffer) {
		if (bytes.toString("latin1", 0, 4) !== "VBSP") {
			throw new Error("this is not a map");
		}
		const version = bytes.readInt32LE(4);
		if (version !== 20) {
			throw new Error(`map version ${version} is not read, only 20`);
		}
		this.bytes = bytes;
	}

	private lump(row: number): { bytes: Buffer; size: number; version: number } {
		const at = HEADER + row * 16;
		const [from, length, version, unpacked] = [0, 4, 8, 12].map((skip) =>
			this.bytes.readInt32LE(at + skip)
		) as [number, number, number, number];
		if (from < 0 || length < 0 || from + length > this.bytes.length) {
			throw new Error(`the map ends before its part ${row} does`);
		}
		return {
			bytes: this.bytes.subarray(from, from + length),
			// A packed part says how big it is once unpacked.
			size: unpacked > 0 ? unpacked : length,
			version,
		};
	}

	/** Bytes as they are in the map, for the parts this file walks through. */
	private plain(row: number): Buffer {
		const { bytes, size } = this.lump(row);
		if (bytes.length !== size) {
			throw new Error("a packed map has no views to read");
		}
		return bytes;
	}

	private leafBytes(): number {
		return this.lump(LUMP.leafs).version === 0 ? OLD_LEAF_BYTES : LEAF_BYTES;
	}

	rows(): Row[] {
		const entities = this.plain(LUMP.entities).toString("latin1");
		return [
			...KEPT.map(([name, row, bytes, limit]) => ({
				limit,
				name,
				value: this.lump(row).size / bytes,
			})),
			{
				limit: 65_536,
				name: "leafs",
				value: this.lump(LUMP.leafs).size / this.leafBytes(),
			},
			{
				limit: 2048,
				name: "entities at map start",
				value: entities.match(/"classname"/g)?.length ?? 0,
			},
		];
	}

	/** The leaf a spot is in: down the tree from the world's own head. */
	private leafAt(at: Vec): number {
		const nodes = this.plain(LUMP.nodes);
		const planes = this.plain(LUMP.planes);
		let node = this.plain(MODELS).readInt32LE(36);
		while (node >= 0) {
			const from = node * NODE_BYTES;
			const plane = nodes.readInt32LE(from) * PLANE_BYTES;
			const over =
				planes.readFloatLE(plane) * at[0] +
				planes.readFloatLE(plane + 4) * at[1] +
				planes.readFloatLE(plane + 8) * at[2] -
				planes.readFloatLE(plane + 12);
			node = nodes.readInt32LE(from + (over >= 0 ? 4 : 8));
		}
		return -1 - node;
	}

	/** Which clusters can be seen from a cluster. Runs of zero bytes are packed. */
	private seenFrom(cluster: number): (other: number) => boolean {
		const vis = this.plain(LUMP.vis);
		if (vis.length === 0) {
			throw new Error("the map has no visibility table: vvis did not run");
		}
		const count = vis.readInt32LE(0);
		const row = new Uint8Array((count + 7) >> 3);
		let at = vis.readInt32LE(4 + cluster * 8);
		for (let out = 0; out < row.length; ) {
			const value = vis.readUInt8(at);
			at += 1;
			if (value === 0) {
				out += vis.readUInt8(at);
				at += 1;
			} else {
				row[out] = value;
				out += 1;
			}
		}
		return (other) =>
			other >= 0 && ((row[other >> 3] ?? 0) & (1 << (other & 7))) !== 0;
	}

	/** What may have to be drawn for somebody at a spot. */
	view(label: string, at: Vec): View {
		const leafs = this.plain(LUMP.leafs);
		const size = this.leafBytes();
		const own = this.leafAt(at) * size;
		const cluster = leafs.readInt16LE(own + 4);
		if (cluster < 0) {
			throw new Error(`${label} is inside a wall`);
		}
		const sees = this.seenFrom(cluster);
		const listed = this.plain(FACES_OF_LEAFS);
		const faces = new Set<number>();
		const tiles = new Set<number>();
		let [open, seen] = [0, 0];
		for (let leaf = 0; leaf < leafs.length; leaf += size) {
			if (leafs.readInt32LE(leaf) & SOLID) {
				continue;
			}
			open += 1;
			if (!sees(leafs.readInt16LE(leaf + 4))) {
				continue;
			}
			seen += 1;
			const first = leafs.readUInt16LE(leaf + 20);
			for (let row = 0; row < leafs.readUInt16LE(leaf + 22); row++) {
				faces.add(listed.readUInt16LE((first + row) * 2));
			}
			const tile = (skip: number, edge: number) =>
				Math.floor((leafs.readInt16LE(leaf + skip) + edge + WORLD_HALF) / TILE);
			for (let x = tile(8, 1); x <= tile(14, -1); x++) {
				for (let y = tile(10, 1); y <= tile(16, -1); y++) {
					tiles.add(y * 1000 + x);
				}
			}
		}
		return {
			faces: faces.size,
			label,
			share: seen / open,
			triangles: tiles.size * TILE_TRIANGLES,
		};
	}
}

/** Spots from which more of the map is drawn than we allow, in words. */
export const overSeen = (
	views: readonly Pick<View, "label" | "share">[]
): string[] =>
	views.flatMap(({ label, share }) => {
		const most = MOST_SEEN[label];
		return most !== undefined && share > most
			? [
					`Too much is drawn from ${label}: ${Math.round(share * 1000) / 10}% of the map, and we allow ${most * 100}%.`,
				]
			: [];
	});

export function report(bytes: Buffer): { page: string; wrong: string[] } {
	const bsp = new Bsp(bytes);
	const rows = bsp.rows();
	const ground = new Ground(hills());
	const views = MEASURES.map(({ at, label, note }) => ({
		...bsp.view(label, [...at, standAt(ground, at) + EYES]),
		note,
	}));
	const drawn = views.map(
		({ faces, label, note, share, triangles }) =>
			`| ${label} | ${note} | ${Math.round(share * 100)}% | ${faces} | ${triangles} |`
	);
	return {
		page: [
			table("Finished map", rows),
			"",
			"At most this much is drawn from each spot (no frame rate):",
			"",
			"| Spot | Where | Of the map | Faces | Ground triangles |",
			"| --- | --- | ---: | ---: | ---: |",
			...drawn,
		].join("\n"),
		wrong: [...overLimits(rows), ...overSeen(views)],
	};
}

if (import.meta.main) {
	const [file] = process.argv.slice(2);
	if (!file) {
		console.error("usage: bun tools/own-maps/bsp.ts <map.bsp>");
		process.exit(2);
	}
	const { page, wrong } = report(await readFile(file));
	console.log(page);
	for (const words of wrong) {
		console.error(`::error::${words}`);
	}
	process.exitCode = wrong.length > 0 ? 1 : 0;
}
