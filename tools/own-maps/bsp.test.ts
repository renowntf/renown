import { describe, expect, test } from "bun:test";

import { Bsp } from "./bsp";
import { overLimits } from "./limits";

/** A finished map with only the parts a test gives it. */
function mapWith(
	parts: Record<number, Buffer>,
	unpacked: Record<number, number> = {}
): Buffer {
	const header = Buffer.alloc(8 + 64 * 16 + 4);
	header.write("VBSP", "latin1");
	header.writeInt32LE(20, 4);
	const bodies: Buffer[] = [];
	let at = header.length;
	for (const [row, body] of Object.entries(parts)) {
		const from = 8 + Number(row) * 16;
		header.writeInt32LE(at, from);
		header.writeInt32LE(body.length, from + 4);
		header.writeInt32LE(1, from + 8);
		header.writeInt32LE(unpacked[Number(row)] ?? 0, from + 12);
		bodies.push(body);
		at += body.length;
	}
	return Buffer.concat([header, ...bodies]);
}

const ENTITIES = Buffer.from(
	'{\n"classname" "worldspawn"\n}\n{\n"classname" "logic_auto"\n}\n\0',
	"latin1"
);

const valueOf = (bsp: Bsp, name: string) =>
	bsp.rows().find((row) => row.name === name)?.value;

/** Two rooms, west and east of x = 0, that do not see each other. */
function twoRooms(): Buffer {
	const plane = Buffer.alloc(20);
	plane.writeFloatLE(1, 0);
	const node = Buffer.alloc(32);
	node.writeInt32LE(-2, 4);
	node.writeInt32LE(-3, 8);
	const leafs = Buffer.alloc(32 * 3);
	// Leaf 0 is the solid one every map starts with.
	leafs.writeInt32LE(1, 0);
	leafs.writeInt16LE(-1, 4);
	for (const [leaf, cluster, from, to, first, count] of [
		[1, 0, 0, 1024, 0, 2],
		[2, 1, -2048, 0, 2, 1],
	] as const) {
		const at = leaf * 32;
		leafs.writeInt16LE(cluster, at + 4);
		leafs.writeInt16LE(from, at + 8);
		leafs.writeInt16LE(0, at + 10);
		leafs.writeInt16LE(to, at + 14);
		leafs.writeInt16LE(1024, at + 16);
		leafs.writeUInt16LE(first, at + 20);
		leafs.writeUInt16LE(count, at + 22);
	}
	const vis = Buffer.alloc(4 + 16 + 2);
	vis.writeInt32LE(2, 0);
	vis.writeInt32LE(20, 4);
	vis.writeInt32LE(21, 12);
	vis[20] = 0b01;
	vis[21] = 0b10;
	const faces = Buffer.alloc(6);
	faces.writeUInt16LE(7, 0);
	faces.writeUInt16LE(7, 2);
	faces.writeUInt16LE(9, 4);
	return mapWith({
		0: ENTITIES,
		1: plane,
		10: leafs,
		14: Buffer.alloc(48),
		16: faces,
		4: vis,
		5: node,
	});
}

describe("the numbers of a finished map", () => {
	test("each part is counted by the size of one thing in it", () => {
		const bsp = new Bsp(
			mapWith({ 0: ENTITIES, 1: Buffer.alloc(60), 26: Buffer.alloc(352) })
		);
		expect(valueOf(bsp, "planes")).toBe(3);
		expect(valueOf(bsp, "displacements")).toBe(2);
		expect(valueOf(bsp, "entities at map start")).toBe(2);
	});

	test("a packed part counts with its full size", () => {
		const bsp = new Bsp(
			mapWith({ 0: ENTITIES, 18: Buffer.alloc(10) }, { 18: 12 * 9000 })
		);
		expect(valueOf(bsp, "brushes")).toBe(9000);
		expect(overLimits(bsp.rows())).toEqual([
			"Too many brushes: 9000, and TF2 takes 8192 at most.",
		]);
	});

	test("a file that is no map, or ends too early, is refused", () => {
		expect(() => new Bsp(Buffer.from("nothing here"))).toThrow("not a map");
		const cut = mapWith({ 0: ENTITIES, 1: Buffer.alloc(60) }).subarray(0, -40);
		expect(() => new Bsp(cut).rows()).toThrow("ends before");
	});
});

describe("how much is drawn from a spot", () => {
	test("only what the spot's own part of the map can see counts", () => {
		const bsp = new Bsp(twoRooms());
		expect(bsp.view("east", [100, 100, 64])).toEqual({
			faces: 1,
			label: "east",
			share: 0.5,
			triangles: 128,
		});
		expect(bsp.view("west", [-100, 100, 64]).triangles).toBe(256);
	});

	test("a map without a visibility table says so", () => {
		const leafs = Buffer.alloc(64);
		const node = Buffer.alloc(32);
		node.writeInt32LE(-2, 4);
		node.writeInt32LE(-2, 8);
		const bsp = new Bsp(
			mapWith({
				1: Buffer.alloc(20),
				10: leafs,
				14: Buffer.alloc(48),
				4: Buffer.alloc(0),
				5: node,
			})
		);
		expect(() => bsp.view("M1", [0, 0, 0])).toThrow("vvis did not run");
	});
});
