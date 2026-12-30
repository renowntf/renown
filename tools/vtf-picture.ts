// The picture in a Valve texture file (VTF), for the build tools that need a
// photo TF2 keeps as a texture (pool-photos.ts). A VTF ends with its largest
// mip, so the picture is the last bytes of the file. Transparency is dropped.

const DXT1 = 13;
const DXT5 = 15;
/** Bytes per pixel and the place of red, green and blue in the plain formats. */
const PLAIN: Record<number, [size: number, rgb: number[]]> = {
	0: [4, [0, 1, 2]],
	1: [4, [3, 2, 1]],
	2: [3, [0, 1, 2]],
	3: [3, [2, 1, 0]],
	12: [4, [2, 1, 0]],
};

export interface Picture {
	/** Red, green and blue, a byte each, row by row. */
	data: Buffer;
	height: number;
	width: number;
}

/** Red, green and blue of a 5:6:5 colour, 0 to 255. */
function colour565(value: number): number[] {
	return [
		(Math.floor(value / 2048) * 255) / 31,
		((Math.floor(value / 32) % 64) * 255) / 63,
		((value % 32) * 255) / 31,
	];
}

function mix(a: number[], b: number[], share: number): number[] {
	return a.map((value, i) => value * (1 - share) + (b[i] ?? 0) * share);
}

/** The four colours of one 4x4 block. Only DXT1 has the three-colour kind. */
function blockColours(block: Buffer, dxt1: boolean): number[][] {
	const first = block.readUInt16LE(0);
	const second = block.readUInt16LE(2);
	const a = colour565(first);
	const b = colour565(second);
	return dxt1 && first <= second
		? [a, b, mix(a, b, 1 / 2), [0, 0, 0]]
		: [a, b, mix(a, b, 1 / 3), mix(a, b, 2 / 3)];
}

function readBlocks(mip: Buffer, picture: Picture, dxt1: boolean): void {
	const { data, height, width } = picture;
	const bytes = dxt1 ? 8 : 16;
	let at = 0;
	for (let top = 0; top < height; top += 4) {
		for (let left = 0; left < width; left += 4) {
			// A DXT5 block starts with 8 bytes of transparency.
			const block = mip.subarray(at + bytes - 8, at + bytes);
			const colours = blockColours(block, dxt1);
			at += bytes;
			for (let i = 0; i < 16; i++) {
				const row = block[4 + Math.floor(i / 4)] ?? 0;
				const pick = Math.floor(row / 4 ** (i % 4)) % 4;
				const pixel = (top + Math.floor(i / 4)) * width + left + (i % 4);
				data.set((colours[pick] ?? []).map(Math.round), pixel * 3);
			}
		}
	}
}

export function vtfPicture(file: Buffer): Picture {
	const width = file.readUInt16LE(16);
	const height = file.readUInt16LE(18);
	const format = file.readInt32LE(52);
	const pixels = width * height;
	const picture = { data: Buffer.alloc(pixels * 3), height, width };
	if (format === DXT1 || format === DXT5) {
		const bytes = format === DXT1 ? pixels / 2 : pixels;
		readBlocks(file.subarray(file.length - bytes), picture, format === DXT1);
		return picture;
	}
	const plain = PLAIN[format];
	if (!plain) {
		throw new Error(`no reader for VTF format ${format}`);
	}
	const [size, rgb] = plain;
	const mip = file.subarray(file.length - pixels * size);
	for (let pixel = 0; pixel < pixels; pixel++) {
		for (const [channel, from] of rgb.entries()) {
			picture.data[pixel * 3 + channel] = mip[pixel * size + from] ?? 0;
		}
	}
	return picture;
}
