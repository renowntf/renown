// The average colour and the size of every material our own maps use, written
// into a compiled map:
//   bun tools/own-maps/colours.ts <map.bsp>
// Runs between vbsp and vvis. vbsp takes both from TF2's textures, but the
// compile has TF2's dedicated server, which comes without them: every material
// gets black and a size of 0. Black walls throw no light back, so vrad makes
// the shadows too dark, and the picture from above is black all over.
//
// The numbers are the ones Valve's own compile wrote into the maps that come
// with TF2. A new material needs its row here, or the compile stops.

import { readFile, writeFile } from "node:fs/promises";

export interface Look {
	/** Average red, green and blue of its texture, 0 to 1, linear light. */
	colour: readonly [number, number, number];
	/** Width and height of its texture. */
	size: readonly [number, number];
}

const look = (
	red: number,
	green: number,
	blue: number,
	width: number,
	height = width
): Look => ({ colour: [red, green, blue], size: [width, height] });

export const LOOKS: Readonly<Record<string, Look>> = {
	"brick/wall028": look(0.278, 0.2297, 0.1957, 1024, 2048),
	"brick/wall029": look(0.3007, 0.2348, 0.1994, 1024, 2048),
	"concrete/concretewall001b": look(0.5252, 0.4292, 0.3409, 1024),
	"concrete/concretewall011": look(0.4865, 0.4308, 0.3755, 1024),
	"concrete/concretewall011b": look(0.4102, 0.3717, 0.3278, 1024),
	"dev/graygrid": look(0.3104, 0.3104, 0.3104, 512),
	"dev/reflectivity_30": look(0.2956, 0.2957, 0.2957, 512),
	"metal/ibeam001b": look(0.1383, 0.124, 0.1259, 512, 1024),
	"metal/metaldoor001": look(0.1633, 0.1603, 0.161, 1024),
	"metal/wall011g": look(0.2127, 0.1762, 0.1897, 1024),
	"metal/wall016": look(0.1971, 0.2355, 0.243, 1024),
	"metal/wall026": look(0.2427, 0.1152, 0.08, 1024),
	"metal/wall027": look(0.1412, 0.0746, 0.0484, 1024),
	"nature/blendgroundtograss001b": look(0.4214, 0.2619, 0.1187, 1024),
	"nature/blendgroundtograss007_nodetail": look(0.2931, 0.2329, 0.1625, 1024),
	"nature/blendgroundtosnow001": look(0.2931, 0.2329, 0.1625, 1024),
	"nature/blendrockground004": look(0.2724, 0.1076, 0.0417, 1024),
	"nature/gravelground001": look(0.1958, 0.1356, 0.0745, 1024),
	"nature/rockwall010": look(0.3739, 0.1619, 0.1211, 1024),
	"nature/rockwall012": look(0.2478, 0.1032, 0.0624, 1024),
	"nature/rockwall013": look(0.3227, 0.1691, 0.0997, 1024),
	"tools/toolsnodraw": look(0.9135, 0.6699, 0.012, 64),
	"tools/toolsskybox": look(0.4408, 0.7424, 0.9667, 128),
	"tools/toolstrigger": look(0.9503, 0.3223, 0, 64),
	"wood/grain_elevator_facade_13": look(0.3295, 0.0947, 0.0621, 1024),
	"wood/grain_elevator_facade_14b": look(0.1659, 0.0857, 0.0641, 1024),
	"wood/wood_beam02": look(0.165, 0.0726, 0.0484, 1024),
	"wood/wood_beam03": look(0.1517, 0.0967, 0.0761, 1024),
	"wood/wood_bridge001": look(0.1297, 0.092, 0.0758, 1024),
	"wood/wood_bridge002": look(0.4189, 0.3601, 0.2706, 1024),
	"wood/wood_wall001": look(0.3526, 0.3029, 0.2641, 1024),
	"wood/wood_wall002": look(0.1723, 0.0943, 0.074, 1024),
	"wood/wood_wall005b": look(0.3754, 0.1171, 0.0721, 1024),
};

const HEADER = 8;
const LUMP = { looks: 2, names: 43, starts: 44 } as const;
/** Three floats of colour, the name's row, then width and height twice. */
const LOOK_BYTES = 32;

/** vbsp gives some materials a copy of their own for the map, by this name. */
const COPY = /^maps\/[^/]+\/(.+?)(?:_wvt_patch|(?:_-?\d+){3})?$/;

/** The row of a material, by any name vbsp has for it. */
export function lookOf(name: string): Look | undefined {
	const plain = name.toLowerCase().replaceAll("\\", "/");
	return LOOKS[plain.replace(COPY, "$1")];
}

function lump(map: Buffer, row: number): Buffer {
	const at = HEADER + row * 16;
	const [from, length] = [map.readInt32LE(at), map.readInt32LE(at + 4)];
	if (from < 0 || length < 0 || from + length > map.length) {
		throw new Error(`the map ends before its part ${row} does`);
	}
	if (map.readInt32LE(at + 12) !== 0) {
		throw new Error("a packed map takes no colours: give it before it is packed");
	}
	return map.subarray(from, from + length);
}

/** Writes the colours into the map. Returns the names of its materials. */
export function paint(map: Buffer): string[] {
	if (map.toString("latin1", 0, 4) !== "VBSP") {
		throw new Error("this is not a map");
	}
	const [looks, names, starts] = [LUMP.looks, LUMP.names, LUMP.starts].map(
		(row) => lump(map, row)
	) as [Buffer, Buffer, Buffer];
	const found: string[] = [];
	const unknown: string[] = [];
	for (let at = 0; at < looks.length; at += LOOK_BYTES) {
		const from = starts.readInt32LE(looks.readInt32LE(at + 12) * 4);
		const name = names.toString("latin1", from, names.indexOf(0, from));
		const own = lookOf(name);
		if (!own) {
			unknown.push(name);
			continue;
		}
		found.push(name);
		for (const [row, value] of own.colour.entries()) {
			looks.writeFloatLE(value, at + row * 4);
		}
		for (const [row, value] of [...own.size, ...own.size].entries()) {
			looks.writeInt32LE(value, at + 16 + row * 4);
		}
	}
	if (unknown.length > 0) {
		throw new Error(`no colour in colours.ts for ${unknown.join(", ")}`);
	}
	return found;
}

if (import.meta.main) {
	const [file] = process.argv.slice(2);
	if (!file) {
		console.error("usage: bun tools/own-maps/colours.ts <map.bsp>");
		process.exit(2);
	}
	const map = await readFile(file);
	const names = paint(map);
	await writeFile(file, map);
	console.log(`Colours for ${names.length} materials: ${names.join(", ")}`);
}
