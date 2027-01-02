// A square picture as a PNG, in base64.

import { crc32, deflateSync } from "node:zlib";

function chunk(name: string, data: Uint8Array): Buffer {
	const body = Buffer.concat([Buffer.from(name), data]);
	const size = Buffer.alloc(4);
	size.writeUInt32BE(data.length);
	const sum = Buffer.alloc(4);
	sum.writeUInt32BE(crc32(body));
	return Buffer.concat([size, body, sum]);
}

/** Each pixel as red, green, blue and how solid it is, 0 to 255. */
export function toPng(
	side: number,
	pixel: (column: number, row: number) => number[]
): string {
	const rows = Buffer.alloc(side * (side * 4 + 1));
	let at = 0;
	for (let row = 0; row < side; row++) {
		at += 1;
		for (let column = 0; column < side; column++) {
			for (const value of pixel(column, row)) {
				rows[at] = Math.round(value);
				at += 1;
			}
		}
	}
	const head = Buffer.alloc(13);
	head.writeUInt32BE(side, 0);
	head.writeUInt32BE(side, 4);
	head.set([8, 6, 0, 0, 0], 8);
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk("IHDR", head),
		chunk("IDAT", deflateSync(rows)),
		chunk("IEND", Buffer.alloc(0)),
	]).toString("base64");
}
