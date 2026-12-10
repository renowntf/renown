// The still of each Workshop map: the picture the lobby, the run debrief and
// the map profile show full screen until the live 3D map has drawn its first
// frame (and for good without WebGL). Before this tool those pages drew the
// Workshop item's preview thumbnail (512x512, tools/workshop-import) at the
// full width of the screen, so it was blurred to a smear.
//
// The map's Workshop page also carries the author's in-game screenshots at
// full size (1280 to 2560 px wide). This tool takes the widest of them that
// is screen-shaped, keeps it at up to STILL_WIDTH pixels wide and writes it
// as WebP to apps/web/public/assets/maps/stills/<map>.webp, then
// writes the list of stills with their sizes to
// apps/web/src/components/map-stills.ts. next/image makes the 1x and 2x
// sizes of the srcset from that file.
//
//   bun tools/map-stills.ts              every Workshop map
//   bun tools/map-stills.ts <map> [...]  only these maps
//
// tools/map-stills.json overrides the choice for a map whose screenshots
// carry a logo, text or a wave chart, or are too small (map-stills-picks.ts):
// - a number picks that screenshot of the page (1 is the first)
// - a path picks a picture the site already has under public/assets/maps (a
//   view of the map's background pool, lobby/map-backgrounds.ts), as it is
// - "wiki:<file>" picks a screenshot on the TF2 Wiki
// - "render" keeps the still tools/map-stills-render.ts drew from the map's
//   own 3D scene, for a map with no clean screenshot anywhere
//
// Steam and the TF2 Wiki are asked about one page or picture a second.

import {
	existsSync,
	mkdirSync,
	readFileSync,
	realpathSync,
	writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

import { WORKSHOP_MAPS } from "../packages/game-data/src/workshop";
import { parsePick, type StillSize, stillsListFile } from "./map-stills-picks";
import { fetchBytes } from "./workshop-import/steam";

/** Widest still kept: the Workshop screenshots' own 2560 px. */
const STILL_WIDTH = 2560;
/** Narrowest source taken: a laptop screen's width, so a still is never blown
 * up much on a 1440 px wide screen. */
const MIN_SOURCE_WIDTH = 1280;
/** A screen-shaped view, from 16:10 to 21:9. */
const MIN_ASPECT = 1.55;
const MAX_ASPECT = 2.4;
const QUALITY = 86;
const MAX_PICTURE_BYTES = 20_000_000;

const root = resolve(import.meta.dir, "..");
const outDir = join(root, "apps/web/public/assets/maps/stills");
const listFile = join(root, "apps/web/src/components/map-stills.ts");
const mapsDir = join(root, "apps/web/public/assets/maps");
/** { "<map id>": <screenshot number> | "<path>" | "wiki:<file>" | "render" } */
const picks = JSON.parse(
	readFileSync(join(root, "tools/map-stills.json"), "utf8")
) as Record<string, number | string>;

interface SharpPipeline {
	metadata: () => Promise<{ height?: number; width?: number }>;
	resize: (options: {
		width: number;
		withoutEnlargement: boolean;
	}) => SharpPipeline;
	toBuffer: () => Promise<Buffer>;
	webp: (options: { effort: number; quality: number }) => SharpPipeline;
}
type Sharp = (input: Buffer) => SharpPipeline;
// sharp is a dependency of next, so resolve it from next's own folder (bun
// links the web app's next there).
const sharp = createRequire(
	join(realpathSync(join(root, "apps/web/node_modules/next")), "package.json")
)("sharp") as Sharp;

const SCREENSHOT =
	/highlight_strip_screenshot"[^>]*>\s*<img src="(https:\/\/images\.steamusercontent\.com\/ugc\/\d+\/[0-9A-F]+\/)/g;

const pause = () => new Promise((done) => setTimeout(done, 1000));

/** The full-size screenshots on a Workshop page, in the page's order. */
async function screenshots(workshopId: string): Promise<string[]> {
	const page = (
		await fetchBytes(
			`https://steamcommunity.com/sharedfiles/filedetails/?id=${workshopId}`,
			5_000_000
		)
	).toString("utf8");
	return [...new Set([...page.matchAll(SCREENSHOT)].map((m) => m[1] ?? ""))];
}

interface Still {
	bytes: number;
	height: number;
	shot: number | string;
	width: number;
}

async function stillOf(path: string, shot: number | string): Promise<Still> {
	const still = readFileSync(path);
	const size = await sharp(still).metadata();
	return {
		bytes: still.length,
		height: size.height ?? 0,
		shot,
		width: size.width ?? 0,
	};
}

/** Writes a source picture as the map's still, at up to STILL_WIDTH. */
async function writeStill(
	mapId: string,
	source: Buffer,
	shot: number | string
): Promise<Still> {
	const still = await sharp(source)
		.resize({ width: STILL_WIDTH, withoutEnlargement: true })
		.webp({ effort: 6, quality: QUALITY })
		.toBuffer();
	const path = join(outDir, `${mapId}.webp`);
	writeFileSync(path, still);
	return stillOf(path, shot);
}

/** The widest screen-shaped screenshot of the Workshop page (or the picked
 * one); the page's order breaks a tie. */
async function fromWorkshop(
	mapId: string,
	workshopId: string,
	picked: number | null
): Promise<Still> {
	const urls = await screenshots(workshopId);
	const order = picked ? [picked] : urls.map((_, index) => index + 1);
	let best: { shot: number; source: Buffer; width: number } | null = null;
	for (const shot of order) {
		const url = urls[shot - 1];
		if (!url) {
			continue;
		}
		// biome-ignore lint/performance/noAwaitInLoops: one picture a second, so Steam is not flooded.
		await pause();
		const source = await fetchBytes(url, MAX_PICTURE_BYTES);
		const { height = 0, width = 0 } = await sharp(source).metadata();
		const aspect = width / Math.max(1, height);
		const fits = aspect >= MIN_ASPECT && aspect <= MAX_ASPECT;
		console.log(
			`  ${mapId} shot ${shot}: ${width}x${height}${fits ? "" : ", not screen-shaped"}`
		);
		if (fits && width > (best?.width ?? 0)) {
			best = { shot, source, width };
		}
	}
	if (!best || best.width < MIN_SOURCE_WIDTH) {
		throw new Error(
			`${mapId}: no screenshot of ${MIN_SOURCE_WIDTH} px or more; pick one in tools/map-stills.json`
		);
	}
	return writeStill(mapId, best.source, best.shot);
}

async function makeStill(mapId: string, workshopId: string): Promise<Still> {
	const pick = parsePick(mapId, picks[mapId]);
	const path = join(outDir, `${mapId}.webp`);
	switch (pick.kind) {
		case "render":
			if (!existsSync(path)) {
				throw new Error(
					`${mapId}: no render yet; run bun tools/map-stills-render.ts ${mapId}`
				);
			}
			return stillOf(path, "render");
		case "path":
			writeFileSync(path, readFileSync(join(mapsDir, pick.path)));
			return stillOf(path, pick.path);
		case "wiki": {
			const source = await fetchBytes(pick.url, MAX_PICTURE_BYTES);
			return writeStill(mapId, source, `wiki:${pick.file}`);
		}
		case "shot":
			return fromWorkshop(mapId, workshopId, pick.shot);
		default:
			return fromWorkshop(mapId, workshopId, null);
	}
}

/** The list the site reads, rewritten from the stills on disk. */
async function writeList(): Promise<void> {
	const stills: StillSize[] = [];
	for (const map of WORKSHOP_MAPS) {
		const path = join(outDir, `${map.id}.webp`);
		if (existsSync(path)) {
			// biome-ignore lint/performance/noAwaitInLoops: one still in memory at a time.
			const { height = 0, width = 0 } = await sharp(
				readFileSync(path)
			).metadata();
			stills.push({ height, id: map.id, width });
		}
	}
	writeFileSync(listFile, stillsListFile(stills));
}

const only = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
for (const map of WORKSHOP_MAPS) {
	if (only.length > 0 && !only.includes(map.id)) {
		continue;
	}
	// biome-ignore lint/performance/noAwaitInLoops: one map a second, so Steam and the wiki are not flooded.
	await pause();
	const still = await makeStill(map.id, map.workshopId);
	console.log(
		`${map.id}: ${still.shot}, ${still.width}x${still.height}, ${still.bytes} bytes`
	);
}
await writeList();
