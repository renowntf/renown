// Draws each map's overview for the live match view: the play space of the
// map seen from straight above with its real textures, the way the TF2
// Wiki shows a map's overview. It comes from the same 3D version of the
// map the lobby shows (public/assets/maps/3d, made by tools/map3d from the
// map's own .bsp), so every map that has one gets an overview, stock or
// Workshop, with no hand work.
//
// Each overview covers exactly the patch of the map its radar picture does
// (src/components/portal/live-radar-maps.generated.ts, from
// scripts/map-radar.ts), so a game position lands on the same spot of both.
// Run map-radar.ts first for a new map.
//
// Roofs and ceilings over the places a merc gets to are cut away a little
// over head height, the way the radar picture finds those floors
// (map-radar/bake.ts), so a room shows its floor, not its roof, and a
// cut wall is drawn flat dark. The game's baked light is left out: one
// sun lights the whole map and casts its shadows (map-overview/page.ts).
//
//   cd apps/web && bun scripts/map-overview.ts            every map
//   cd apps/web && bun scripts/map-overview.ts mvm_decoy  some maps
//
// It bundles scripts/map-overview/page.ts, serves it with the map files on
// a local port and opens it in headless Chrome (CHROME, else Playwright's
// headless shell), which draws each map with WebGL (SwiftShader when there
// is no GPU) and sends back a WebP. Writes
// public/assets/maps/overview/<map>.webp and
// src/components/portal/live-overview-maps.generated.ts. The pictures are
// drawn from Valve's map files, so they are TF2 files
// (tools/tf-assets/README.md): add them to the manifest, not to git.

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, file, serve } from "bun";

import { RADAR_MAPS } from "../src/components/portal/live-radar-maps.generated";
import { type ClipBrush, floorHeights } from "./map-radar/bake";
import { clipsOf, load, navOf } from "./map-radar";

const WEB = fileURLToPath(new URL("..", import.meta.url));
const MAPS_3D = join(WEB, "public/assets/maps/3d");
const OUT = join(WEB, "public/assets/maps/overview");
const TABLE = join(
	WEB,
	"src/components/portal/live-overview-maps.generated.ts"
);
/** The longer side of an overview, in pixels. */
const LONG_SIDE = 2048;
/** Cells the cut reaches past a floor's edge, so the walls around it are
 * cut at the same height. */
const WALL_CELLS = 2;
/** How far from a higher floor a floor is cut at that one's height, in HU:
 * what a railing and its posts keep a merc off a deck's rim. */
const RIM_HU = 24;
/** Where nobody walks: nothing is cut. */
const NO_CUT = 1e9;
/** How long all the maps may take in a software renderer. */
const STOP_AFTER_MS = 30 * 60_000;

function chrome(): string {
	if (process.env.CHROME) {
		return process.env.CHROME;
	}
	const cache = join(homedir(), ".cache/ms-playwright");
	const shells = existsSync(cache)
		? readdirSync(cache)
				.filter((name) => name.startsWith("chromium_headless_shell-"))
				.sort()
				.reverse()
		: [];
	for (const shell of shells) {
		const path = join(
			cache,
			shell,
			"chrome-headless-shell-linux64/chrome-headless-shell"
		);
		if (existsSync(path)) {
			return path;
		}
	}
	throw new Error("map-overview: no Chrome (set CHROME)");
}

/** Carries each floor's height `cells` cells past its edge (the highest
 * of the floors beside a cell), so the walls around it are cut too. */
function spread(
	from: Float32Array,
	columns: number,
	rows: number,
	cells: number
): Float32Array {
	let heights = from;
	for (let pass = 0; pass < cells; pass += 1) {
		const next = heights.slice();
		for (let r = 0; r < rows; r += 1) {
			for (let c = 0; c < columns; c += 1) {
				const i = r * columns + c;
				if (!Number.isNaN(heights[i] as number)) {
					continue;
				}
				let most = Number.NaN;
				for (const [dc, dr] of [
					[1, 0],
					[-1, 0],
					[0, 1],
					[0, -1],
				] as const) {
					const cc = c + dc;
					const rr = r + dr;
					const h =
						cc < 0 || rr < 0 || cc >= columns || rr >= rows
							? Number.NaN
							: (heights[rr * columns + cc] as number);
					if (!Number.isNaN(h) && !(h <= most)) {
						most = h;
					}
				}
				next[i] = most;
			}
		}
		heights = next;
	}
	return heights;
}

/** Gives each floor the height of the highest floor within `cells` cells
 * of it. A deck's rim under its railing is no floor a merc stands on, so
 * the cell there shows the floor below the deck: cut at that floor's
 * height, the deck would lose a ragged strip along its edge. */
function raised(
	from: Float32Array,
	columns: number,
	rows: number,
	cells: number
): Float32Array {
	const highest = (heights: Float32Array, step: number, count: number) => {
		const out = heights.slice();
		for (let i = 0; i < heights.length; i += 1) {
			const at = step === 1 ? i % columns : Math.floor(i / columns);
			const first = Math.max(-cells, -at);
			const last = Math.min(cells, count - 1 - at);
			for (let d = first; d <= last; d += 1) {
				const h = heights[i + d * step] as number;
				if (h > (out[i] as number)) {
					out[i] = h;
				}
			}
		}
		return out;
	};
	return highest(highest(from, 1, columns), columns, rows);
}

/** The floors of a map over its radar picture's patch, for the page, a
 * float per cell each, rows from the top: the height to cut above, a 1 or
 * 0 for whether a merc gets there, and a 1 or 0 for whether the cell is
 * cut at all. The grid is in the headers. */
async function floorsOf(map: string): Promise<Response> {
	const radar = RADAR_MAPS[map] as (typeof RADAR_MAPS)[string];
	const { seeds, world } = await load(map);
	let clips: ClipBrush[] = [];
	try {
		clips = clipsOf(map) ?? [];
	} catch {
		// No Python or numpy here: the floors are near enough without clips.
	}
	const floors = floorHeights(
		world,
		seeds,
		radar.cell,
		clips,
		{
			maxX: radar.x0 + radar.width * radar.cell,
			maxY: radar.y0,
			minX: radar.x0,
			minY: radar.y0 - radar.height * radar.cell,
		},
		navOf(map)
	);
	const { columns, rows } = floors;
	const cells = columns * rows;
	// The page reads the cut's edge between cells, so it runs smooth: the
	// heights reach further out than the cut does.
	const cut = spread(
		raised(floors.heights, columns, rows, Math.ceil(RIM_HU / floors.cell)),
		columns,
		rows,
		WALL_CELLS
	);
	const heights = spread(cut, columns, rows, 2);
	const out = new Float32Array(cells * 3);
	out.set(heights.map((h) => (Number.isNaN(h) ? NO_CUT : h)));
	out.set(
		floors.heights.map((h) => (Number.isNaN(h) ? 0 : 1)),
		cells
	);
	out.set(
		cut.map((h) => (Number.isNaN(h) ? 0 : 1)),
		cells * 2
	);
	return new Response(out.buffer as ArrayBuffer, {
		headers: {
			"x-grid": [floors.cell, columns, rows, floors.x0, floors.y0].join(","),
		},
	});
}

function table(sizes: Map<string, [number, number]>): string {
	const rows = [...sizes.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(
			([map, [width, height]]) =>
				`\t${map}: { height: ${height}, width: ${width} },`
		)
		.join("\n");
	return `// Made by apps/web/scripts/map-overview.ts: do not edit by hand.
//
// The maps with an overview (public/assets/maps/overview/<map>.webp): the
// map from straight above, textured, over the same patch as its radar
// picture (live-radar-maps.generated.ts), at this size in pixels.

export const OVERVIEW_MAPS: Readonly<
\tRecord<string, { height: number; width: number }>
> = {
${rows}
};
`;
}

async function main(): Promise<void> {
	const wanted = process.argv.slice(2);
	const maps = Object.keys(RADAR_MAPS)
		.filter((map) => wanted.length === 0 || wanted.includes(map))
		.filter((map) => existsSync(join(MAPS_3D, `${map}.glb`)));
	if (maps.length === 0) {
		throw new Error("map-overview: no map with a radar table row and a .glb");
	}
	const jobs = maps.map((map) => {
		const radar = RADAR_MAPS[map] as (typeof RADAR_MAPS)[string];
		const longHu = Math.max(radar.width, radar.height) * radar.cell;
		return { ...radar, map, pixelsPerHu: LONG_SIDE / longHu };
	});

	const built = await build({
		entrypoints: [join(WEB, "scripts/map-overview/page.ts")],
		target: "browser",
	});
	if (!built.success || !built.outputs[0]) {
		throw new Error(
			`map-overview: the page did not build\n${built.logs.join("\n")}`
		);
	}
	const script = await built.outputs[0].text();
	const html = `<!doctype html><html><body style="margin:0"><script type="module">${script.replaceAll("</script", "<\\/script")}</script></body></html>`;

	mkdirSync(OUT, { recursive: true });
	// Keep the rows of maps not drawn this time.
	const sizes = new Map<string, [number, number]>();
	try {
		const { OVERVIEW_MAPS } = await import(TABLE);
		for (const [map, size] of Object.entries(
			OVERVIEW_MAPS as Record<string, { height: number; width: number }>
		)) {
			sizes.set(map, [size.width, size.height]);
		}
	} catch {
		// No table yet.
	}

	let finish: () => void = () => undefined;
	const finished = new Promise<void>((done) => {
		finish = done;
	});
	const started = Date.now();
	let failed = 0;
	const server = serve({
		async fetch(request) {
			const path = new URL(request.url).pathname;
			if (path === "/") {
				return new Response(html, { headers: { "content-type": "text/html" } });
			}
			if (path === "/jobs") {
				return Response.json(jobs);
			}
			if (path.startsWith("/floors/")) {
				const map = path.slice(8);
				return maps.includes(map)
					? await floorsOf(map)
					: new Response("missing", { status: 404 });
			}
			if (path.startsWith("/3d/")) {
				const name = path.slice(4);
				if (!/^[\w.-]+$/.test(name)) {
					return new Response("bad name", { status: 400 });
				}
				const asset = file(join(MAPS_3D, name));
				return (await asset.exists())
					? new Response(asset)
					: new Response("missing", { status: 404 });
			}
			const [, kind, map = ""] = path.split("/");
			if (request.method === "POST" && kind === "out" && maps.includes(map)) {
				const bytes = new Uint8Array(await request.arrayBuffer());
				writeFileSync(join(OUT, `${map}.webp`), bytes);
				const job = jobs.find((j) => j.map === map) as (typeof jobs)[number];
				const width = Math.round(job.width * job.cell * job.pixelsPerHu);
				const height = Math.round(job.height * job.cell * job.pixelsPerHu);
				sizes.set(map, [width, height]);
				console.log(
					`${map}: ${width}x${height}, ${Math.round(bytes.length / 1024)} KB, ${Math.round((Date.now() - started) / 1000)} s`
				);
				return new Response("ok");
			}
			if (request.method === "POST" && kind === "fail") {
				failed += 1;
				console.error(`${map}: failed\n${await request.text()}`);
				return new Response("ok");
			}
			if (request.method === "POST" && kind === "done") {
				finish();
				return new Response("ok");
			}
			return new Response("not found", { status: 404 });
		},
		hostname: "127.0.0.1",
		port: 0,
	});

	const browser = spawn(
		chrome(),
		[
			"--headless",
			"--no-sandbox",
			"--use-angle=swiftshader",
			"--enable-unsafe-swiftshader",
			"--ignore-gpu-blocklist",
			"--js-flags=--max-old-space-size=4096",
			`http://127.0.0.1:${server.port}/`,
		],
		{ stdio: ["ignore", "ignore", "pipe"] }
	);
	const timer = setTimeout(() => {
		console.error("map-overview: out of time");
		failed += 1;
		finish();
	}, STOP_AFTER_MS);
	try {
		await finished;
	} finally {
		clearTimeout(timer);
		browser.kill("SIGKILL");
		server.stop(true);
	}
	writeFileSync(TABLE, table(sizes));
	if (failed > 0) {
		process.exitCode = 1;
	}
}

await main();
