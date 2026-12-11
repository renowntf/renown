// Every lobby spot (lobby-spots.ts) against its real map: a squad of each
// size from 1 to 10 must stand clear of the map, on its floor, with no two
// mercs in each other. A failure names the spot, the squad size, the slot,
// the numbers to move it by and what it hits.
//
// The map is the page's own (public/assets/maps/3d/<map>.glb, made by
// tools/map3d), read from disk; that is why the loader lives in a test file
// (the page reads it in map-scene.ts).

import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
	type Material,
	type Mesh,
	type Object3D,
	type Texture,
	Vector3,
} from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { LOBBY_SPOTS, slotOffsets } from "./lobby-spots";
import {
	type Problem,
	squadProblems,
	type World,
} from "./lobby-spots-clearance";
import { LOBBY_STAND_INS, lobbySceneOf, MAP_SCENES } from "./map-backdrop";
import { inSkybox } from "./map-scene-dress";

const MAPS_3D = join(import.meta.dir, "../../../public/assets/maps/3d");
/** Scene units per Hammer unit when the file does not say (tools/map3d/
 * world.py: SCALE, kept in the file's extras). */
const DEFAULT_SCALE = 1 / 50;
/** three names repeated nodes prop_1, prop_2 and so on: all one "prop". */
const NODE_NUMBER = /_\d+$/;
const MESH_PART = /^mesh(_\d+)*$/;
const SIZES = Array.from({ length: 10 }, (_, i) => i + 1);
/** The stock MvM maps; each must have a spot from the first version on. */
const STOCK_MVM = [
	"mvm_bigrock",
	"mvm_coaltown",
	"mvm_decoy",
	"mvm_ghost_town",
	"mvm_mannhattan",
	"mvm_mannworks",
	"mvm_rottenburg",
];
/** Loading a map and testing 55 hulls on each of its spots. */
const MAP_TIMEOUT = 60_000;

/** Whether a mesh stops a merc: not the sky box, not the 3D skybox, not a
 * light shaft or other additive glow (the marks map-scene-dress.ts draws
 * them by). */
function isSolid(mesh: Mesh): boolean {
	const extras = (mesh.material as Material).userData ?? {};
	return !(extras.sky || extras.sky3d || extras.additive || inSkybox(mesh));
}

/** The map node a mesh came from ("world", "prop"): three names the parts
 * of a mesh with several materials mesh_0_1, mesh_0_2 and so on under a group
 * with the node's name, and repeated names prop_1, prop_2. */
function nodeName(mesh: Object3D): string {
	let node: Object3D | null = mesh;
	while (node && (node.name === "" || MESH_PART.test(node.name))) {
		node = node.parent;
	}
	return (node?.name ?? "mesh").replace(NODE_NUMBER, "");
}

/** A map's solid triangles in HU, each with what it belongs to ("world" or
 * "prop", then its material). The scene is (x, z, -y) of the map times its
 * scale (tools/map3d/world.py: to_scene), so this turns it back. */
async function loadWorld(map: string): Promise<World> {
	const bytes = readFileSync(join(MAPS_3D, `${map}.glb`));
	const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
	// A test needs no pictures: every texture is skipped. GLTFLoader takes
	// null as "no texture", though its types only allow a texture.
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
	const out: number[] = [];
	const sources: number[] = [];
	const names: string[] = [];
	const point = new Vector3();
	root.traverse((child) => {
		if (!((child as Partial<Mesh>).isMesh && isSolid(child as Mesh))) {
			return;
		}
		const mesh = child as Mesh;
		const position = mesh.geometry.getAttribute("position");
		const index = mesh.geometry.getIndex();
		const count = index ? index.count : position.count;
		const name = `${nodeName(mesh)} ${(mesh.material as Material).name}`;
		const source = names.includes(name)
			? names.indexOf(name)
			: names.push(name) - 1;
		for (let i = 0; i < count; i += 1) {
			point
				.fromBufferAttribute(position, index ? index.getX(i) : i)
				.applyMatrix4(mesh.matrixWorld);
			out.push(point.x / scale, -point.z / scale, point.y / scale);
			if (i % 3 === 0) {
				sources.push(source);
			}
		}
	});
	return {
		count: out.length / 9,
		names,
		sources: Uint32Array.from(sources),
		triangles: Float32Array.from(out),
	};
}

const finite = (values: readonly number[]) =>
	values.every((n) => Number.isFinite(n));

describe("lobby spots: the map loader", () => {
	test(
		"reads a map's solid world and props in HU, no sky",
		async () => {
			const world = await loadWorld("mvm_mannworks");
			expect(world.count).toBeGreaterThan(100_000);
			expect(world.sources).toHaveLength(world.count);
			const kinds = new Set(world.names?.map((name) => name.split(" ")[0]));
			expect([...kinds].sort()).toEqual(["prop", "world"]);
			// Map bounds in HU: within Source's +-16384 grid, and far past
			// the scene's own units (tens), so the scale was undone.
			let reach = 0;
			for (const n of world.triangles) {
				reach = Math.max(reach, Math.abs(n));
			}
			expect(reach).toBeGreaterThan(1000);
			expect(reach).toBeLessThanOrEqual(16_384);
		},
		MAP_TIMEOUT
	);
});

describe("lobby spots: the file's shape", () => {
	test("each id is map:name, unique, on an MvM map with a 3D scene", () => {
		const bad = LOBBY_SPOTS.filter(
			(spot) =>
				!(
					spot.map.startsWith("mvm_") &&
					spot.id.startsWith(`${spot.map}:`) &&
					spot.id.length > spot.map.length + 1 &&
					existsSync(join(MAPS_3D, `${spot.map}.glb`))
				)
		).map((spot) => spot.id);
		expect(bad).toEqual([]);
		const ids = LOBBY_SPOTS.map((spot) => spot.id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	test("origins and yaws are numbers", () => {
		const bad = LOBBY_SPOTS.filter(
			(spot) =>
				!(spot.origin.length === 3 && finite([...spot.origin, spot.yaw]))
		).map((spot) => spot.id);
		expect(bad).toEqual([]);
	});

	test("every stock MvM map has a spot", () => {
		const mapped = new Set(LOBBY_SPOTS.map((spot) => spot.map));
		expect(STOCK_MVM.filter((map) => !mapped.has(map))).toEqual([]);
	});

	test("every map the lobby draws in 3D is an MvM map with a spot", () => {
		// No map falls back to the ray search of map-scene-spots.ts, whose
		// spots no test checks.
		const mapped = new Set(LOBBY_SPOTS.map((spot) => spot.map));
		const missing = [...MAP_SCENES].filter(
			(map) => !(map.startsWith("mvm_") && mapped.has(map))
		);
		expect(missing).toEqual([]);
	});

	test("the stock PvP maps of the advanced missions stand in on a stock MvM map", () => {
		const pvp = [
			"cp_badlands",
			"cp_foundry",
			"ctf_2fort",
			"koth_viaduct",
			"pl_upward",
		];
		expect(Object.keys(LOBBY_STAND_INS).sort()).toEqual(pvp);
		const scenes = pvp.map((map) => lobbySceneOf(map));
		expect(scenes).toEqual([
			"mvm_bigrock",
			"mvm_mannworks",
			"mvm_decoy",
			"mvm_rottenburg",
			"mvm_coaltown",
		]);
		expect(scenes.every((map) => STOCK_MVM.includes(map ?? ""))).toBe(true);
	});

	test("lobbySceneOf: an MvM map is itself, an unknown map has none", () => {
		expect(lobbySceneOf("mvm_underworld_rc3")).toBe("mvm_underworld_rc3");
		expect(lobbySceneOf("mvm_not_converted")).toBeNull();
		expect(lobbySceneOf("constructor")).toBeNull();
		expect(lobbySceneOf(undefined)).toBeNull();
	});

	test("slotOffsets gives one finite [forward, right] per merc, sizes 1 to 10", () => {
		for (const size of SIZES) {
			const offsets = slotOffsets(size);
			expect(offsets).toHaveLength(size);
			expect(offsets.every((pair) => pair.length === 2 && finite(pair))).toBe(
				true
			);
		}
	});
});

/** Problems as lines a person can act on. */
const lines = (problems: Problem[]) =>
	problems.map(
		(p) => `${p.spot} size ${p.size} slot ${p.slot}: ${p.kind}, ${p.detail}`
	);

const maps = [...new Set(LOBBY_SPOTS.map((spot) => spot.map))].sort();

describe("lobby spots: squads fit on the map", () => {
	for (const map of maps) {
		test(
			`${map}: squads of 1 to 10 stand clear, on the floor`,
			async () => {
				const world = await loadWorld(map);
				const problems = LOBBY_SPOTS.filter((spot) => spot.map === map).flatMap(
					(spot) =>
						SIZES.flatMap((size) =>
							squadProblems(spot, slotOffsets(size), world)
						)
				);
				expect(lines(problems)).toEqual([]);
			},
			MAP_TIMEOUT
		);
	}
});
