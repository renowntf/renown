import { describe, expect, test } from "bun:test";

import { LOOKS, lookOf, paint } from "./colours";
import { mapWith } from "./made-map";
import { makeMap } from "./world/map";

const LOOK_BYTES = 32;
const LOOKS_AT = 8 + 64 * 16 + 4;
const { entities, world } = makeMap();

/** What vbsp leaves on a machine without textures: names, and all black. */
function blackMap(names: readonly string[], packed = false): Buffer {
	const looks = Buffer.alloc(names.length * LOOK_BYTES);
	const starts = Buffer.alloc(names.length * 4);
	let at = 0;
	for (const [row, name] of names.entries()) {
		// The names are in another order than the materials.
		const other = names.length - 1 - row;
		looks.writeInt32LE(other, row * LOOK_BYTES + 12);
		starts.writeInt32LE(at, row * 4);
		at += name.length + 1;
	}
	return mapWith(
		{
			2: looks,
			43: Buffer.from(`${names.join("\0")}\0`, "latin1"),
			44: starts,
		},
		packed ? { 2: looks.length } : {}
	);
}

describe("the colours of a compiled map", () => {
	test("every material of our map has a colour and a size", () => {
		const used = new Set(
			[...world.solids, ...entities.flatMap(({ solids }) => solids ?? [])]
				.flatMap(({ faces }) => faces)
				.map(({ material }) => material)
		);
		expect([...used].filter((name) => !lookOf(name))).toEqual([]);
	});

	test("no colour is black and none is over 1", () => {
		for (const { colour, size } of Object.values(LOOKS)) {
			expect(Math.max(...colour)).toBeGreaterThan(0.02);
			expect(Math.max(...colour)).toBeLessThanOrEqual(1);
			expect(Math.min(...size)).toBeGreaterThan(0);
		}
	});

	test("each material gets its own colour, and nothing else changes", () => {
		const names = ["NATURE/ROCKWALL010", "tools/toolsnodraw"];
		const map = blackMap(names);
		const length = map.length;
		expect(paint(map)).toEqual(["tools/toolsnodraw", "NATURE/ROCKWALL010"]);
		expect(map).toHaveLength(length);
		const rock = LOOKS["nature/rockwall010"];
		const at = LOOKS_AT + LOOK_BYTES;
		expect(map.readFloatLE(at)).toBeCloseTo(rock?.colour[0] ?? 0, 5);
		expect(map.readFloatLE(at + 8)).toBeCloseTo(rock?.colour[2] ?? 0, 5);
		expect(map.readInt32LE(at + 12)).toBe(0);
		expect([16, 20, 24, 28].map((skip) => map.readInt32LE(at + skip))).toEqual([
			1024, 1024, 1024, 1024,
		]);
	});

	test("a copy that vbsp made for the map has the colour of its material", () => {
		const rock = LOOKS["nature/blendrockground004"];
		expect(
			lookOf("maps/mvm_renown_world/nature/blendrockground004_wvt_patch")
		).toEqual(rock as NonNullable<typeof rock>);
		expect(
			lookOf("maps/mvm_renown_world/nature/blendrockground004_64_-128_96")
		).toEqual(rock as NonNullable<typeof rock>);
	});

	test("a material without a colour stops the compile", () => {
		expect(() => paint(blackMap(["brick/none_of_ours"]))).toThrow(
			"no colour in colours.ts for brick/none_of_ours"
		);
	});

	test("a packed map and a file that is no map are refused", () => {
		expect(() => paint(blackMap(["tools/toolsnodraw"], true))).toThrow("packed");
		expect(() => paint(Buffer.from("nothing here"))).toThrow("not a map");
	});
});
