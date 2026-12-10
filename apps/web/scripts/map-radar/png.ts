// A small indexed PNG writer for the radar pictures (map-radar.ts): one
// byte per pixel into a palette with alpha, so a picture of a few dozen
// colours packs to a few dozen kilobytes.

import { crc32, deflateSync } from "node:zlib";

/** An RGBA colour, 0 to 255 each. */
export type Rgba = readonly [number, number, number, number];

function chunk(type: string, data: Uint8Array): Uint8Array {
	const out = new Uint8Array(12 + data.length);
	const view = new DataView(out.buffer);
	view.setUint32(0, data.length);
	out.set(new TextEncoder().encode(type), 4);
	out.set(data, 8);
	view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
	return out;
}

/** The PNG of a picture of palette indices, rows from the top. */
export function indexedPng(
	width: number,
	height: number,
	pixels: Uint8Array,
	palette: readonly Rgba[]
): Uint8Array {
	const header = new Uint8Array(13);
	const view = new DataView(header.buffer);
	view.setUint32(0, width);
	view.setUint32(4, height);
	header.set([8, 3, 0, 0, 0], 8);
	const rows = new Uint8Array((width + 1) * height);
	for (let y = 0; y < height; y += 1) {
		rows[y * (width + 1)] = 0;
		rows.set(pixels.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
	}
	const parts = [
		Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
		chunk("IHDR", header),
		chunk(
			"PLTE",
			Uint8Array.from(palette.flatMap((colour) => colour.slice(0, 3)))
		),
		chunk("tRNS", Uint8Array.from(palette.map(([, , , a]) => a))),
		chunk("IDAT", deflateSync(rows, { level: 9 })),
		chunk("IEND", new Uint8Array(0)),
	];
	const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
	let at = 0;
	for (const part of parts) {
		out.set(part, at);
		at += part.length;
	}
	return out;
}
