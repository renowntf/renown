// Reading files out of a TF2 VPK (Valve's pack format, version 1 or 2), for
// the build tools that need stock game files the install keeps packed: the
// robot roster reads the stock population files (scripts/population/*.pop)
// straight out of tf2_misc_dir.vpk.
//
// A pack is a directory file (<name>_dir.vpk) with a tree of entries, and
// numbered archives (<name>_000.vpk ...) that hold most of the data. An entry
// keeps a few "preload" bytes in the tree and the rest in an archive, or in
// the directory file itself (archive index 0x7fff).

import { readFileSync } from "node:fs";

const SIGNATURE = 0x55_aa_12_34;
const IN_DIRECTORY = 0x7f_ff;
const TERMINATOR = 0xff_ff;
const DIR_SUFFIX = /_dir\.vpk$/i;
const ENTRY_BYTES = 18;

interface VpkEntry {
	archive: number;
	length: number;
	offset: number;
	preload: Buffer;
}

export interface Vpk {
	/** Every file in the pack, as lower-case paths with forward slashes. */
	paths: () => string[];
	/** One file's bytes, or undefined when the pack has no such file. */
	read: (path: string) => Buffer | undefined;
}

function readString(data: Buffer, at: number): [string, number] {
	const end = data.indexOf(0, at);
	return [data.toString("latin1", at, end), end + 1];
}

/** Every entry of the tree, by lower-case path. A tree lists extensions,
 * then folders under each, then file names under each, each list ending in
 * an empty string. */
function readTree(
	data: Buffer,
	start: number,
	label: string
): Map<string, VpkEntry> {
	const entries = new Map<string, VpkEntry>();
	let at = start;
	const next = () => {
		const [value, after] = readString(data, at);
		at = after;
		return value;
	};
	for (let ext = next(); ext; ext = next()) {
		for (let folder = next(); folder; folder = next()) {
			for (let name = next(); name; name = next()) {
				if (data.readUInt16LE(at + 16) !== TERMINATOR) {
					throw new Error(`${label}: a broken entry at byte ${at}`);
				}
				const preloadBytes = data.readUInt16LE(at + 4);
				const entry: VpkEntry = {
					archive: data.readUInt16LE(at + 6),
					length: data.readUInt32LE(at + 12),
					offset: data.readUInt32LE(at + 8),
					preload: data.subarray(
						at + ENTRY_BYTES,
						at + ENTRY_BYTES + preloadBytes
					),
				};
				at += ENTRY_BYTES + preloadBytes;
				const path = `${folder === " " ? "" : `${folder}/`}${name}.${ext}`;
				entries.set(path.toLowerCase(), entry);
			}
		}
	}
	return entries;
}

/** Opens a pack by its directory file (".../tf2_misc_dir.vpk"). */
export function openVpk(dirFile: string): Vpk {
	const data = readFileSync(dirFile);
	if (data.readUInt32LE(0) !== SIGNATURE) {
		throw new Error(`${dirFile} is not a VPK directory file`);
	}
	const version = data.readUInt32LE(4);
	const treeSize = data.readUInt32LE(8);
	const headerSize = version === 2 ? 28 : 12;
	const dataStart = headerSize + treeSize;
	const entries = readTree(data, headerSize, dirFile);

	const archives = new Map<number, Buffer>();
	const archive = (index: number): Buffer => {
		let hit = archives.get(index);
		if (!hit) {
			hit = readFileSync(
				dirFile.replace(DIR_SUFFIX, `_${String(index).padStart(3, "0")}.vpk`)
			);
			archives.set(index, hit);
		}
		return hit;
	};

	return {
		paths: () => [...entries.keys()],
		read(path) {
			const entry = entries.get(path.replaceAll("\\", "/").toLowerCase());
			if (!entry) {
				return;
			}
			if (entry.length === 0) {
				return Buffer.from(entry.preload);
			}
			const source =
				entry.archive === IN_DIRECTORY ? data : archive(entry.archive);
			const start =
				entry.archive === IN_DIRECTORY
					? dataStart + entry.offset
					: entry.offset;
			return Buffer.concat([
				entry.preload,
				source.subarray(start, start + entry.length),
			]);
		},
	};
}
