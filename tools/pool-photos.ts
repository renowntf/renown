// The photo of each Attack on Teufort map: the picture the lobby, the map wall
// and the run debrief show. TF2 itself has one for nearly every map it ships,
// but most are prints in a collage (the loading screen's "menu photos"), so
// pool-photos.txt says which print to take and how it is turned. This tool
// cuts it out level, 16:9 and without its white frame, and writes it as WebP.
//
//   bun tools/pool-photos.ts <tf folder> <out folder> [<map> ...]
//
// The photos are Valve's, so they stay out of git: put them into
// apps/web/public/assets/maps/pool and pack them (tools/tf-assets/README.md).
// The site knows a map's photo by the list in
// apps/web/src/components/pool-photos.ts.

import { mkdirSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

import { openVpk } from "./tf-vpk";
import { type Picture, vtfPicture } from "./vtf-picture";
import { bspPakfile, listArchive, readArchiveEntry } from "./workshop-archive";

/** The crops are given in 512ths of the texture's width. */
const UNITS = 512;
/** Widest photo made: a print has 130 to 600 real pixels across. */
const WIDTH = 640;
const WIDE = 1024;
const QUALITY = 86;
const MAX_TEXTURE_BYTES = 8_000_000;
const SPACES = /\s+/;

interface SharpPipeline {
	extract: (area: {
		height: number;
		left: number;
		top: number;
		width: number;
	}) => SharpPipeline;
	png: () => SharpPipeline;
	resize: (width: number, height: number) => SharpPipeline;
	rotate: (degrees: number) => SharpPipeline;
	toBuffer: (options: { resolveWithObject: true }) => Promise<{
		data: Buffer;
		info: { height: number; width: number };
	}>;
	toFile: (path: string) => Promise<unknown>;
	webp: (options: { effort: number; quality: number }) => SharpPipeline;
}
type Sharp = (
	input: Buffer,
	options?: { raw: { channels: 3; height: number; width: number } }
) => SharpPipeline;

const root = resolve(import.meta.dir, "..");

export interface Pick {
	map: string;
	source: string;
	turn: number;
	width: number;
	x: number;
	y: number;
}

/** The lines of pool-photos.txt. */
export function readPicks(text: string): Pick[] {
	const picks: Pick[] = [];
	for (const line of text.split("\n")) {
		if (line.trim() && !line.startsWith("#")) {
			const [map = "", source = "", ...numbers] = line.trim().split(SPACES);
			const [x = 0, y = 0, width = 0, turn = 0] = numbers.map(Number);
			picks.push({ map, source, turn, width, x, y });
		}
	}
	return picks;
}

/** A texture the map file carries itself, for a map with none in the packs. */
function fromMapFile(tf: string, map: string, path: string): Buffer | null {
	const pak = bspPakfile(readFileSync(join(tf, "maps", `${map}.bsp`)));
	if (!pak) {
		return null;
	}
	const entry = listArchive(pak).find(
		({ name }) => name.toLowerCase() === path
	);
	return entry ? readArchiveEntry(pak, entry, MAX_TEXTURE_BYTES) : null;
}

function texturePath({ map, source }: Pick): string {
	const names: Record<string, string> = {
		sheet: `maps/menu_photos_${map}`,
		thumb: `maps/menu_thumb_${map}`,
	};
	return `materials/vgui/${names[source] ?? source}.vtf`;
}

async function writePhoto(
	sharp: Sharp,
	picture: Picture,
	pick: Pick,
	file: string
): Promise<void> {
	const scale = picture.width / UNITS;
	const turned = await sharp(picture.data, {
		raw: { channels: 3, height: picture.height, width: picture.width },
	})
		.rotate(-pick.turn)
		.png()
		.toBuffer({ resolveWithObject: true });
	// Where the middle of the crop is after the turn about the sheet's middle.
	const angle = (-pick.turn * Math.PI) / 180;
	const dx = pick.x * scale - picture.width / 2;
	const dy = pick.y * scale - picture.height / 2;
	const x = turned.info.width / 2 + dx * Math.cos(angle) - dy * Math.sin(angle);
	const y =
		turned.info.height / 2 + dx * Math.sin(angle) + dy * Math.cos(angle);
	const width = Math.round(pick.width * scale);
	const height = Math.round((width * 9) / 16);
	const out = width >= WIDE ? WIDE : WIDTH;
	await sharp(turned.data)
		.extract({
			height,
			left: Math.max(0, Math.round(x - width / 2)),
			top: Math.max(0, Math.round(y - height / 2)),
			width,
		})
		.resize(out, (out * 9) / 16)
		.webp({ effort: 6, quality: QUALITY })
		.toFile(file);
}

if (import.meta.main) {
	const [tf, out, ...only] = process.argv.slice(2);
	if (!(tf && out)) {
		throw new Error("use: bun tools/pool-photos.ts <tf folder> <out folder>");
	}
	// sharp is a dependency of next, so resolve it from next's own folder.
	const sharp = createRequire(
		join(realpathSync(join(root, "apps/web/node_modules/next")), "package.json")
	)("sharp") as Sharp;
	const textures = openVpk(join(tf, "tf2_textures_dir.vpk"));
	const text = readFileSync(join(root, "tools/pool-photos.txt"), "utf8");
	mkdirSync(out, { recursive: true });
	for (const pick of readPicks(text)) {
		if (only.length > 0 && !only.includes(pick.map)) {
			continue;
		}
		const path = texturePath(pick);
		const file = textures.read(path) ?? fromMapFile(tf, pick.map, path);
		if (!file) {
			throw new Error(`${pick.map}: TF2 has no ${path}`);
		}
		const to = join(out, `${pick.map}.webp`);
		await writePhoto(sharp, vtfPicture(file), pick, to);
	}
}
