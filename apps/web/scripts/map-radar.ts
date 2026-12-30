// Bakes the radar pictures of the live match view (portal/live-radar.tsx):
// each 3D map the lobby shows (public/assets/maps/3d, made by tools/map3d)
// seen from straight above, with the floors mercs walk on shaded by height
// (map-radar/bake.ts). Writes public/assets/maps/radar/<map>.png and the
// table that places a game position on them,
// src/components/portal/live-radar-maps.generated.ts.
//
//   cd apps/web && bun scripts/map-radar.ts            every map
//   cd apps/web && bun scripts/map-radar.ts mvm_decoy  some maps
//
// Run it again after a map's 3D version changes. Workshop maps are best done
// on GitHub (.github/workflows/map-pictures.yml), which gets their .bsp files.

import { spawnSync } from "node:child_process";
import {
	existsSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Material, type Mesh, type Texture, Vector3 } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import {
	bakeRadar,
	CELL_BUILDING,
	CELL_EDGE,
	CELL_FLOOR,
	CELL_LEDGE,
	CELL_VOID,
	type ClipBrush,
	cellFor,
	FLOOR_SHADES,
	type Played,
	type Point,
	type RadarBake,
	type RadarWorld,
	regionOf,
} from "./map-radar/bake";
import { type NavArea, readNav } from "./map-radar/nav";
import { indexedPng, type Rgba } from "./map-radar/png";

const WEB = fileURLToPath(new URL("..", import.meta.url));
const MAPS_3D = join(WEB, "public/assets/maps/3d");
const OUT = join(WEB, "public/assets/maps/radar");
const TABLE = join(WEB, "src/components/portal/live-radar-maps.generated.ts");
const TOOLS = join(WEB, "../../tools");
/** The nav meshes the game servers run with (tools/tf-assets). */
const NAVS = join(WEB, "../../game/tf/maps");
/** Where the maps' own files are, for their player clips: TF2's maps, then
 * the Workshop downloads of TF2 (steamapps/workshop/content/440), and any
 * more folders in TF_WORKSHOP (as from steamcmd +workshop_download_item).
 * TF_DIR changes TF2's folder. */
const TF =
	process.env.TF_DIR ?? "E:/SteamLibrary/steamapps/common/Team Fortress 2/tf";
const WORKSHOPS = [
	join(TF, "../../../workshop/content/440"),
	...(process.env.TF_WORKSHOP ?? "").split(delimiter).filter(Boolean),
];
/** Scene units per HU when the file does not say (tools/map3d/world.py). */
const DEFAULT_SCALE = 1 / 50;
/** The longer side of a picture, about, in cells. */
const PIXELS = 1100;
/** The finest cell, in HU: a merc is 48 across. */
const LEAST = 6;

/** The colours: nothing, a building, the edge of the walkable ground, a
 * ledge, then the floors from low (dark) to high (light), in the warm
 * paper browns of the site. */
function palette(): Rgba[] {
	const low = [86, 72, 56];
	const high = [226, 208, 170];
	const floors = Array.from({ length: FLOOR_SHADES }, (_, i) => {
		const t = i / (FLOOR_SHADES - 1);
		return [
			...low.map((value, k) =>
				Math.round(value + ((high[k] as number) - value) * t)
			),
			255,
		] as unknown as Rgba;
	});
	const colours: Rgba[] = [];
	colours[CELL_VOID] = [0, 0, 0, 0];
	colours[CELL_BUILDING] = [52, 44, 36, 255];
	colours[CELL_EDGE] = [24, 19, 14, 255];
	colours[CELL_LEDGE] = [62, 50, 38, 255];
	colours.splice(CELL_FLOOR, FLOOR_SHADES, ...floors);
	return colours;
}

interface Loaded {
	seeds: Point[];
	world: RadarWorld;
}

function skipped(mesh: Mesh): boolean {
	const extras = (mesh.material as Material).userData ?? {};
	if (extras.sky || extras.sky3d || extras.additive) {
		return true;
	}
	for (let node: Mesh["parent"] = mesh; node; node = node.parent) {
		if (node.userData?.sky3d) {
			return true;
		}
	}
	return false;
}

/** A map's solid triangles in HU and the points its cameras show. The
 * scene is (x, z, -y) of the map times its scale (tools/map3d/world.py:
 * to_scene), so this turns it back. */
export async function load(map: string): Promise<Loaded> {
	const bytes = readFileSync(join(MAPS_3D, `${map}.glb`));
	const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
	// No pictures are needed: every texture is skipped (null is "none").
	loader.register(() => ({
		loadTexture: () => Promise.resolve(null as unknown as Texture),
		name: "renown_no_textures",
	}));
	const gltf = await loader.parseAsync(
		bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
		""
	);
	const root = gltf.scene;
	root.updateMatrixWorld(true);
	const scale = Number(root.userData?.scale) || DEFAULT_SCALE;
	const toHu = (p: readonly number[]): Point => [
		(p[0] as number) / scale,
		-(p[2] as number) / scale,
		(p[1] as number) / scale,
	];
	const out: number[] = [];
	const point = new Vector3();
	root.traverse((child) => {
		if (!(child as Partial<Mesh>).isMesh || skipped(child as Mesh)) {
			return;
		}
		const mesh = child as Mesh;
		const position = mesh.geometry.getAttribute("position");
		const index = mesh.geometry.getIndex();
		const count = index ? index.count : position.count;
		for (let i = 0; i < count; i += 1) {
			point
				.fromBufferAttribute(position, index ? index.getX(i) : i)
				.applyMatrix4(mesh.matrixWorld);
			out.push(...toHu([point.x, point.y, point.z]));
		}
	});
	const cameras = (root.userData?.cameras ?? []) as {
		position?: number[];
		target?: number[];
	}[];
	const seeds = cameras.flatMap((camera) =>
		[camera.target, camera.position]
			.filter((p): p is number[] => Array.isArray(p) && p.length === 3)
			.map(toHu)
	);
	return {
		seeds,
		world: { count: out.length / 9, triangles: Float32Array.from(out) },
	};
}

/** The map's .bsp, or null when it is not on this computer. */
function bspOf(map: string): string | null {
	const stock = join(TF, "maps", `${map}.bsp`);
	if (existsSync(stock)) {
		return stock;
	}
	for (const folder of WORKSHOPS.filter((path) => existsSync(path))) {
		for (const item of readdirSync(folder)) {
			const path = join(folder, item, `${map}.bsp`);
			if (existsSync(path)) {
				return path;
			}
		}
	}
	return null;
}

/** The map's player clip brushes (tools/map3d/clips.py), or none. */
function clipsOf(map: string): ClipBrush[] | null {
	const bsp = bspOf(map);
	if (!bsp) {
		return null;
	}
	const run = spawnSync("python", ["-m", "map3d.clips", bsp], {
		cwd: TOOLS,
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
	});
	if (run.status !== 0) {
		throw new Error(`map3d.clips failed for ${map}: ${run.stderr}`);
	}
	return JSON.parse(run.stdout) as ClipBrush[];
}

/** The nav mesh a map's author packed into its .bsp (tools/nav_measure.py),
 * or none when there is no .bsp here or no mesh in it. */
function packedNavOf(map: string): NavArea[] {
	const bsp = bspOf(map);
	if (!bsp) {
		return [];
	}
	const folder = mkdtempSync(join(tmpdir(), "packed-nav-"));
	const out = join(folder, "map.nav");
	try {
		const run = spawnSync(
			"python",
			["-I", join(TOOLS, "nav_measure.py"), "--packed-nav", bsp, out],
			{ encoding: "utf8" }
		);
		if (run.status === 0) {
			return readNav(readFileSync(out));
		}
		// It ends with 1 and no words when the map has no mesh in it.
		if (run.status !== 1 || run.stderr) {
			throw new Error(`nav_measure failed for ${map}: ${run.stderr}`);
		}
		return [];
	} finally {
		rmSync(folder, { force: true, recursive: true });
	}
}

/** The map's nav mesh (map-radar/nav.ts): the one the game servers get, a
 * Workshop map's under its `<map>.ugc<id>.nav` name, else the one packed in
 * the map itself, which TF2 plays with when a server has no other. With
 * none, the bake starts from the map's cameras and its spawn points. */
function navOf(map: string): NavArea[] {
	const stock = join(NAVS, `${map}.nav`);
	if (existsSync(stock)) {
		return readNav(readFileSync(stock));
	}
	const workshop = join(NAVS, "workshop");
	const file = existsSync(workshop)
		? readdirSync(workshop).find(
				(name) => name.startsWith(`${map}.ugc`) && name.endsWith(".nav")
			)
		: undefined;
	return file ? readNav(readFileSync(join(workshop, file))) : packedNavOf(map);
}

/** The spawn points of both teams (tools/nav_measure.py), or none when
 * there is no .bsp here. */
function spawnsOf(map: string): Point[] {
	const bsp = bspOf(map);
	if (!bsp) {
		return [];
	}
	const run = spawnSync(
		"python",
		["-I", join(TOOLS, "nav_measure.py"), "--spawns", bsp],
		{ encoding: "utf8" }
	);
	if (run.status !== 0) {
		throw new Error(`nav_measure failed for ${map}: ${run.stderr}`);
	}
	return JSON.parse(run.stdout) as Point[];
}

/** All a map's own files say of where it is played. */
export function playedOf(map: string): Played {
	return {
		clips: clipsOf(map) ?? [],
		nav: navOf(map),
		spawns: spawnsOf(map),
	};
}

/** The spawn points on no floor the picture shows, each with how far the
 * nearest floor shown is, in HU: a few beside a wall are fine, a whole room
 * of them is not. */
function spawnsMissed(bake: RadarBake, spawns: readonly Point[]): string[] {
	const missed: string[] = [];
	for (const [x, y, z] of spawns) {
		const c = Math.floor((x - bake.x0) / bake.cell);
		const r = Math.floor((bake.y0 - y) / bake.cell);
		let near = Number.POSITIVE_INFINITY;
		for (let i = 0; i < bake.cells.length; i += 1) {
			if ((bake.cells[i] as number) >= CELL_EDGE) {
				const dc = (i % bake.width) - c;
				const dr = Math.floor(i / bake.width) - r;
				near = Math.min(near, Math.hypot(dc, dr));
			}
		}
		if (near > 0) {
			const far = Math.round(near * bake.cell);
			missed.push(`${[x, y, z].map(Math.round).join(" ")} (${far} HU off)`);
		}
	}
	return missed;
}

interface Placed {
	cell: number;
	height: number;
	width: number;
	x0: number;
	y0: number;
}

function table(placed: Map<string, Placed>): string {
	const rows = [...placed.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(
			([map, p]) =>
				`\t${map}: { cell: ${p.cell}, height: ${p.height}, width: ${p.width}, x0: ${p.x0}, y0: ${p.y0} },`
		);
	return `// Made by apps/web/scripts/map-radar.ts: do not edit by hand.
//
// Where each radar picture (public/assets/maps/radar/<map>.png) sits on its
// map: one pixel is \`cell\` Hammer units, the left edge is x = \`x0\`, the
// top edge is y = \`y0\` (y grows up the picture).

export interface RadarMap {
\tcell: number;
\theight: number;
\twidth: number;
\tx0: number;
\ty0: number;
}

export const RADAR_MAPS: Readonly<Record<string, RadarMap>> = {
${rows.join("\n")}
};
`;
}

async function main(): Promise<void> {
	const asked = process.argv.slice(2);
	const maps =
		asked.length > 0
			? asked
			: readdirSync(MAPS_3D)
					.filter((name) => name.endsWith(".glb"))
					.map((name) => name.slice(0, -4))
					.sort();
	const placed = new Map<string, Placed>();
	if (existsSync(TABLE)) {
		const text = readFileSync(TABLE, "utf8");
		for (const match of text.matchAll(
			/\t(\w+): \{\s*cell: (\d+),\s*height: (\d+),\s*width: (\d+),\s*x0: (-?\d+),\s*y0: (-?\d+),?\s*\}/g
		)) {
			const [, map = "", cell, height, width, x0, y0] = match;
			placed.set(map, {
				cell: Number(cell),
				height: Number(height),
				width: Number(width),
				x0: Number(x0),
				y0: Number(y0),
			});
		}
	}
	const colours = palette();
	for (const map of maps) {
		const started = Date.now();
		// biome-ignore lint/performance/noAwaitInLoops: one map at a time keeps memory low.
		const { seeds, world } = await load(map);
		const played = playedOf(map);
		const { clips = [], nav = [], spawns = [] } = played;
		// A first, rough bake finds the play space; the picture is then made
		// again over just that part, at the finer size it allows.
		const rough = bakeRadar(
			world,
			seeds,
			cellFor(world, PIXELS, LEAST),
			played
		);
		const region = regionOf(rough);
		const cell = cellFor(world, PIXELS, LEAST, region);
		const bake =
			cell < rough.cell ? bakeRadar(world, seeds, cell, played, region) : rough;
		writeFileSync(
			join(OUT, `${map}.png`),
			indexedPng(bake.width, bake.height, bake.cells, colours)
		);
		placed.set(map, {
			cell: bake.cell,
			height: bake.height,
			width: bake.width,
			x0: bake.x0,
			y0: bake.y0,
		});
		const missed = spawnsMissed(bake, spawns);
		console.log(
			`${map}: ${bake.width}x${bake.height} at ${cell} HU, ${bake.reached} cells reached, ${bspOf(map) ? `${clips.length} clips` : "no .bsp here, no clips"}, ${nav.length > 0 ? `${nav.length} nav areas` : "no nav"}, ${spawns.length - missed.length} of ${spawns.length} spawn points on it${missed.length > 0 ? ` (not ${missed.join(", ")})` : ""}, ${Date.now() - started} ms`
		);
	}
	writeFileSync(TABLE, table(placed));
}

// Only when run, not when map-overview.ts borrows load and playedOf.
if (import.meta.main) {
	await main();
}
