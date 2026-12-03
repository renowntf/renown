// Shrinks the web portal's images and fonts. Run it after adding or changing
// a file under apps/web/public/assets, then commit the outputs:
//
//   bun tools/optimize-web-assets.ts                  write every output
//   bun tools/optimize-web-assets.ts --delete-sources also delete the PNG, JPG
//                                                     and TTF sources it read
//
// Images go through sharp, which Next.js already installs for its image
// optimizer, so this adds no dependency. Fonts are packed into WOFF2 by the
// small encoder at the bottom of this file (Brotli from node:zlib, tables kept
// as they are, which the WOFF2 format allows as a "null transform").

import { existsSync, readFileSync, statSync, unlinkSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { brotliCompressSync, constants as zlibConstants } from "node:zlib";

// sharp is installed for Next.js, not for tools/, so its types do not resolve
// here: these are the calls this file makes.
interface SharpPipeline {
	avif(options: { effort: number; quality: number }): SharpPipeline;
	clone(): SharpPipeline;
	resize(options: {
		fit: "inside";
		height?: number;
		width?: number;
		withoutEnlargement: boolean;
	}): SharpPipeline;
	toFile(path: string): Promise<unknown>;
	webp(options: {
		effort: number;
		quality: number;
		smartSubsample: boolean;
	}): SharpPipeline;
}
type Sharp = (input: Buffer, options: { failOn: "none" }) => SharpPipeline;

const root = resolve(import.meta.dir, "..");
const assets = join(root, "apps/web/public/assets");

function loadSharp(): Sharp {
	// sharp is a dependency of next, so resolve it from the web app.
	const requireFromWeb = createRequire(
		join(root, "apps/web/node_modules/next/package.json")
	);
	return requireFromWeb("sharp") as Sharp;
}

interface ImageJob {
	/** Write an AVIF next to the WebP (used for CSS image-set backgrounds). */
	avif?: boolean;
	/** Longest allowed side in pixels after resizing. */
	maxSide?: number;
	/** Longest allowed width in pixels after resizing. */
	maxWidth?: number;
	quality: number;
	source: string;
}

// Display sizes come from the portal components; icons ship at twice the
// largest size they are shown at.
const IMAGE_JOBS: readonly ImageJob[] = [
	...["mvm", "halloween", "summer", "winter"].map((name) => ({
		avif: true,
		maxWidth: 1920,
		quality: 72,
		source: `tf2/background-${name}.${name === "halloween" ? "jpg" : "png"}`,
	})),
	{ maxSide: 1024, quality: 80, source: "tf2/contracker-shell.png" },
	{ maxSide: 900, quality: 80, source: "tf2/mvm-tab.png" },
	...[
		"cp_badlands",
		"cp_foundry",
		"ctf_2fort",
		"koth_viaduct",
		"mvm_bigrock",
		"mvm_coaltown",
		"mvm_decoy",
		"mvm_ghost_town",
		"mvm_mannhattan",
		"mvm_mannworks",
		"mvm_rottenburg",
		"pl_upward",
	].map((name) => ({
		maxWidth: 1920,
		quality: 82,
		source: `maps/${name}.png`,
	})),
	// Class art: up to 220 px in the loadout portrait.
	...[
		"demoman",
		"engineer",
		"heavy",
		"medic",
		"pyro",
		"scout",
		"sniper",
		"soldier",
		"spy",
	].map((name) => ({
		maxSide: 440,
		quality: 86,
		source: `tf2/class-${name}.png`,
	})),
	// Slot art: 82 px in the loadout.
	...["primary", "secondary", "melee"].map((name) => ({
		maxSide: 164,
		quality: 86,
		source: `tf2/slot-${name}.png`,
	})),
	// Casual badges: up to 170 px in the item inspector.
	...[2, 3, 4, 5, 6, 7, 8].map((tier) => ({
		maxSide: 340,
		quality: 86,
		source: `tf2/casual-tier${tier}.png`,
	})),
	// Spellbook: up to 170 px in the item inspector.
	{ maxSide: 340, quality: 86, source: "tf2/spellbook.png" },
	// Australium bar: 116 px wide on Mann Co. cards.
	{ maxSide: 232, quality: 86, source: "tf2/australium-bar.png" },
	// Duck Journal: 24 px in the account dock.
	{ maxSide: 48, quality: 90, source: "tf2/duck-journal.png" },
	// MvM credits: 25 px in the account dock.
	{ maxSide: 50, quality: 90, source: "tf2/mvm-credits-large.png" },
	// Robot portraits: 32 px in the wordmark.
	{ maxSide: 64, quality: 90, source: "tf2/robot-class-portraits.png" },
];

const FONT_SOURCES = [
	"tf2/tf2-build.ttf",
	"tf2/tf2.ttf",
	"tf2/tf2-secondary.ttf",
	"tf2/tf2-professor.ttf",
] as const;

function withExtension(path: string, extension: string): string {
	return path.replace(/\.[a-z0-9]+$/i, `.${extension}`);
}

function sizeOf(path: string): number {
	return existsSync(path) ? statSync(path).size : 0;
}

async function optimizeImage(
	sharp: Sharp,
	job: ImageJob
): Promise<[number, number, string[]]> {
	const sourcePath = join(assets, job.source);
	if (!existsSync(sourcePath)) {
		const outputs = [withExtension(job.source, "webp")];
		if (job.avif) {
			outputs.push(withExtension(job.source, "avif"));
		}
		const kept = outputs.reduce(
			(total, output) => total + sizeOf(join(assets, output)),
			0
		);
		console.log(`skip ${job.source} (source already removed)`);
		return [0, kept, []];
	}
	// Read the file into memory first so sharp holds no handle on Windows when
	// --delete-sources removes it afterwards.
	const input = sharp(readFileSync(sourcePath), { failOn: "none" });
	const resized = input.resize({
		fit: "inside",
		height: job.maxSide,
		width: job.maxSide ?? job.maxWidth,
		withoutEnlargement: true,
	});
	const outputs: string[] = [];
	const webpPath = withExtension(sourcePath, "webp");
	await resized
		.clone()
		.webp({ effort: 6, quality: job.quality, smartSubsample: true })
		.toFile(webpPath);
	outputs.push(webpPath);
	if (job.avif) {
		const avifPath = withExtension(sourcePath, "avif");
		await resized
			.clone()
			.avif({ effort: 6, quality: Math.round(job.quality * 0.75) })
			.toFile(avifPath);
		outputs.push(avifPath);
	}
	const after = outputs.reduce((total, output) => total + sizeOf(output), 0);
	return [sizeOf(sourcePath), after, [sourcePath]];
}

// WOFF2 encoder ---------------------------------------------------------------

function base128(value: number): number[] {
	const bytes: number[] = [];
	let rest = value;
	do {
		bytes.unshift(rest & 0x7f);
		rest = Math.floor(rest / 128);
	} while (rest > 0);
	for (let index = 0; index < bytes.length - 1; index++) {
		bytes[index] = (bytes[index] ?? 0) | 0x80;
	}
	return bytes;
}

export function ttfToWoff2(font: Uint8Array): Uint8Array {
	const view = new DataView(font.buffer, font.byteOffset, font.byteLength);
	const flavor = view.getUint32(0);
	const numTables = view.getUint16(4);
	const tables: { data: Uint8Array; tag: string }[] = [];
	for (let index = 0; index < numTables; index++) {
		const record = 12 + index * 16;
		const tag = String.fromCharCode(
			font[record] ?? 0,
			font[record + 1] ?? 0,
			font[record + 2] ?? 0,
			font[record + 3] ?? 0
		);
		const offset = view.getUint32(record + 8);
		const length = view.getUint32(record + 12);
		tables.push({ data: font.subarray(offset, offset + length), tag });
	}
	// The spec wants loca right after glyf; sorting by tag keeps that order.
	tables.sort((a, b) => (a.tag < b.tag ? -1 : 1));
	const directory: number[] = [];
	for (const table of tables) {
		// Tag index 63 means "tag follows". For glyf and loca, transform
		// version 3 is the null transform; for every other table it is 0.
		const nullTransform = table.tag === "glyf" || table.tag === "loca" ? 3 : 0;
		directory.push((nullTransform << 6) | 63);
		for (let index = 0; index < 4; index++) {
			directory.push(table.tag.charCodeAt(index));
		}
		directory.push(...base128(table.data.length));
	}
	const stream = Buffer.concat(tables.map((table) => table.data));
	const compressed = brotliCompressSync(stream, {
		params: {
			[zlibConstants.BROTLI_PARAM_MODE]: zlibConstants.BROTLI_MODE_FONT,
			[zlibConstants.BROTLI_PARAM_QUALITY]: 11,
			[zlibConstants.BROTLI_PARAM_SIZE_HINT]: stream.length,
		},
	});
	const headerSize = 48;
	const unpadded = headerSize + directory.length + compressed.length;
	const length = Math.ceil(unpadded / 4) * 4;
	const totalSfntSize =
		12 +
		16 * numTables +
		tables.reduce(
			(total, table) => total + Math.ceil(table.data.length / 4) * 4,
			0
		);
	const output = new Uint8Array(length);
	const header = new DataView(output.buffer);
	header.setUint32(0, 0x77_4f_46_32); // "wOF2"
	header.setUint32(4, flavor);
	header.setUint32(8, length);
	header.setUint16(12, numTables);
	header.setUint16(14, 0);
	header.setUint32(16, totalSfntSize);
	header.setUint32(20, compressed.length);
	header.setUint16(24, 1);
	header.setUint16(26, 0);
	// Metadata and private blocks stay empty (bytes 28 to 47 are zero).
	output.set(directory, headerSize);
	output.set(compressed, headerSize + directory.length);
	return output;
}

// Main ------------------------------------------------------------------------

const deleteSources = process.argv.includes("--delete-sources");
const sharp = loadSharp();
let before = 0;
let after = 0;
const sources: string[] = [];

for (const job of IMAGE_JOBS) {
	const [jobBefore, jobAfter, jobSources] = await optimizeImage(sharp, job);
	before += jobBefore;
	after += jobAfter;
	sources.push(...jobSources);
	if (jobBefore > 0) {
		console.log(
			`${job.source}: ${Math.round(jobBefore / 1024)} KB -> ${Math.round(jobAfter / 1024)} KB`
		);
	}
}

for (const font of FONT_SOURCES) {
	const sourcePath = join(assets, font);
	const outputPath = withExtension(sourcePath, "woff2");
	if (!existsSync(sourcePath)) {
		console.log(`skip ${font} (source already removed)`);
		after += sizeOf(outputPath);
		continue;
	}
	const woff2 = ttfToWoff2(new Uint8Array(readFileSync(sourcePath)));
	await Bun.write(outputPath, woff2);
	before += sizeOf(sourcePath);
	after += woff2.length;
	sources.push(sourcePath);
	console.log(
		`${font}: ${Math.round(sizeOf(sourcePath) / 1024)} KB -> ${Math.round(woff2.length / 1024)} KB`
	);
}

console.log(
	`total: ${Math.round(before / 1024)} KB of sources -> ${Math.round(after / 1024)} KB of outputs`
);

if (deleteSources) {
	for (const source of sources) {
		unlinkSync(source);
	}
	console.log(`deleted ${sources.length} source files`);
}
