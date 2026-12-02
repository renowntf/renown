// Reads file lists and small text files out of zip archives and out of the
// zip that every Source map (.bsp) carries inside it. Archives come from the
// internet, so nothing is ever unpacked to disk: callers ask for one entry by
// name and get its bytes.

import { inflateRawSync } from "node:zlib";
import { lzmaDecode } from "./workshop-lzma";

export interface ArchiveEntry {
	compressedSize: number;
	/** 0 stored, 8 deflate, 14 LZMA (TF2's compressed maps). */
	method: number;
	/** Path inside the archive with "/" separators, as written. */
	name: string;
	offset: number;
	size: number;
}

const END_OF_DIRECTORY = 0x06_05_4b_50;
const ZIP64_END_OF_DIRECTORY = 0x06_06_4b_50;
const ZIP64_LOCATOR = 0x07_06_4b_50;
const DIRECTORY_ENTRY = 0x02_01_4b_50;
const LOCAL_ENTRY = 0x04_03_4b_50;
const UINT32_MAX = 0xff_ff_ff_ff;
const BSP_PAKFILE_LUMP = 40;
const BSP_LUMP_TABLE = 8;
const BSP_LUMP_SIZE = 16;

function findEndOfDirectory(data: Buffer): number {
	const floor = Math.max(0, data.length - 65_557);
	for (let at = data.length - 22; at >= floor; at--) {
		if (data.readUInt32LE(at) === END_OF_DIRECTORY) {
			return at;
		}
	}
	return -1;
}

function zip64Field(extra: Buffer, wanted: number): number | null {
	let at = 0;
	while (at + 4 <= extra.length) {
		const id = extra.readUInt16LE(at);
		const length = extra.readUInt16LE(at + 2);
		if (id === 1) {
			const start = at + 4 + wanted * 8;
			if (start + 8 <= at + 4 + length) {
				return Number(extra.readBigUInt64LE(start));
			}
			return null;
		}
		at += 4 + length;
	}
	return null;
}

/** Lists a zip archive. Throws when the bytes are not a zip. */
export function listArchive(data: Buffer): ArchiveEntry[] {
	const end = findEndOfDirectory(data);
	if (end < 0) {
		throw new Error("not a zip archive");
	}
	let count = data.readUInt16LE(end + 10);
	let at = data.readUInt32LE(end + 16);
	const locator = end - 20;
	if (locator >= 0 && data.readUInt32LE(locator) === ZIP64_LOCATOR) {
		const record = Number(data.readBigUInt64LE(locator + 8));
		if (data.readUInt32LE(record) === ZIP64_END_OF_DIRECTORY) {
			count = Number(data.readBigUInt64LE(record + 32));
			at = Number(data.readBigUInt64LE(record + 48));
		}
	}
	const entries: ArchiveEntry[] = [];
	for (let index = 0; index < count; index++) {
		if (at + 46 > data.length || data.readUInt32LE(at) !== DIRECTORY_ENTRY) {
			throw new Error("damaged zip directory");
		}
		const nameLength = data.readUInt16LE(at + 28);
		const extraLength = data.readUInt16LE(at + 30);
		const commentLength = data.readUInt16LE(at + 32);
		const extra = data.subarray(
			at + 46 + nameLength,
			at + 46 + nameLength + extraLength
		);
		let size = data.readUInt32LE(at + 24);
		let compressedSize = data.readUInt32LE(at + 20);
		let offset = data.readUInt32LE(at + 42);
		// The zip64 extra field lists only the values that overflowed, in
		// this order: size, compressed size, offset.
		let slot = 0;
		if (size === UINT32_MAX) {
			size = zip64Field(extra, slot++) ?? size;
		}
		if (compressedSize === UINT32_MAX) {
			compressedSize = zip64Field(extra, slot++) ?? compressedSize;
		}
		if (offset === UINT32_MAX) {
			offset = zip64Field(extra, slot) ?? offset;
		}
		entries.push({
			compressedSize,
			method: data.readUInt16LE(at + 10),
			name: data
				.toString("utf8", at + 46, at + 46 + nameLength)
				.replaceAll("\\", "/"),
			offset,
			size,
		});
		at += 46 + nameLength + extraLength + commentLength;
	}
	return entries;
}

/**
 * The bytes of one entry, or null when it is damaged, larger than `maxBytes`
 * or packed in a way this reader does not open.
 */
export function readArchiveEntry(
	data: Buffer,
	entry: ArchiveEntry,
	maxBytes: number
): Buffer | null {
	if (entry.size > maxBytes || entry.compressedSize > maxBytes) {
		return null;
	}
	const at = entry.offset;
	if (at + 30 > data.length || data.readUInt32LE(at) !== LOCAL_ENTRY) {
		return null;
	}
	const start =
		at + 30 + data.readUInt16LE(at + 26) + data.readUInt16LE(at + 28);
	const packed = data.subarray(start, start + entry.compressedSize);
	if (packed.length !== entry.compressedSize) {
		return null;
	}
	if (entry.method === 0) {
		return Buffer.from(packed);
	}
	try {
		if (entry.method === 8) {
			return inflateRawSync(packed, { maxOutputLength: maxBytes });
		}
		if (entry.method === 14 && packed.length > 9) {
			// Two version bytes, the size of the properties, the properties,
			// then the stream.
			const propertiesEnd = 4 + packed.readUInt16LE(2);
			return lzmaDecode(
				packed.subarray(propertiesEnd),
				packed.subarray(4, propertiesEnd),
				entry.size
			);
		}
	} catch {
		return null;
	}
	return null;
}

/** The zip packed into a Source map, or null when the bytes are not a map. */
export function bspPakfile(data: Buffer): Buffer | null {
	if (data.length < 1036 || data.toString("latin1", 0, 4) !== "VBSP") {
		return null;
	}
	const lump = BSP_LUMP_TABLE + BSP_PAKFILE_LUMP * BSP_LUMP_SIZE;
	const offset = data.readInt32LE(lump);
	const length = data.readInt32LE(lump + 4);
	if (offset <= 0 || length <= 0 || offset + length > data.length) {
		return null;
	}
	return data.subarray(offset, offset + length);
}
