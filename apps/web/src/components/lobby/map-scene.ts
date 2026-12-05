// The lobby's live map: the real TF2 map of the mission on the order sheet,
// in 3D behind the squad. tools/map3d converts each map into a .glb (the
// world, its props, the bomb hatch and other model entities, its 3D skybox
// and sky, its spectator cameras), a lightmap atlas and the props' baked
// light, so the map is lit as in game with no lights to work out here:
// every surface is its texture times the light the map compiler baked on
// it (the atlas for the world, a colour on each vertex for the props), and
// the view is shown at the exposure the game would pick for it, inside the
// range the map sets (meter).
//
// The camera stands still. It is put on the map's own floor, where the
// squad stands: the converter's spectator shots say where the open parts
// of the map are and which way they look, and from those the scene picks
// a patch of open, flat ground with a view past it (rays against the
// world, once, on load). The camera then stands behind that patch at the
// height, tilt and distance that make the map's floor meet the squad's
// feet at their own line and scale (the squad stage's 9 degree tilt,
// lineup-stage.ts), so the mercs stand on the map, not on a deck.
//
// No React here: map-backdrop.tsx mounts it on a canvas.

import type * as Three from "three";

import { freeMeshes, loadMercKit } from "../portal/merc-stage-kit";

/** The squad stage looks down this much (lineup-stage.ts STAGE_TILT). */
const TILT = (9 * Math.PI) / 180;
/** The camera's vertical field of view. */
const FOV = 50;
/** A Medic is about 80 map units tall: 1.6 scene units (50 map units each).
 * The squad's merc height in pixels is a Medic's. */
const MERC_UNITS = 1.6;
/** The lowest the camera stands over the squad's floor: a little under a
 * merc's head. */
const MIN_RISE = 1.3;
/** Where the squad stands when the lobby has not drawn it yet: feet low on
 * the canvas, no merc height (NOMINAL_DISTANCE then). */
const NO_STAGE = { feet: 0.86, merc: 0 } as const;
/** The squad's distance before the canvas size is known. */
const NOMINAL_DISTANCE = 3.3;
/** The farthest the camera stands back (a small squad on a phone). */
const MAX_DISTANCE = 9;
/** Turns tried around each shot's own heading. */
const YAWS = [
	0,
	0.4,
	-0.4,
	0.8,
	-0.8,
	1.2,
	-1.2,
	1.6,
	-1.6,
	2.2,
	-2.2,
	Math.PI,
];

interface Shot {
	fov: number;
	position: [number, number, number];
	target: [number, number, number];
}

interface SceneInfo {
	cameras?: Shot[];
	light?: {
		/** The range the map keeps the game's auto exposure in. */
		exposure?: [number, number];
		fog: { color: [number, number, number]; end: number; start: number } | null;
		/** The most light the atlas and the props' colours hold. */
		range?: number;
	};
}

export interface MapSceneOptions {
	/** True once the lobby wants another map: this one is then never drawn. */
	cancelled?: () => boolean;
	/** Which of the good spots to stand on, so each mission opens on its own. */
	firstShot: number;
	lightUrl: string;
	/** Called once the first frame is drawn. */
	onFade: (visible: boolean) => void;
	/** The props' baked light (<map>-props.bin). */
	propLightUrl: string;
	/** Where the squad stands on the canvas: its feet line and a merc's
	 * height, both as fractions of the canvas height; null when it is not
	 * on screen. */
	stage: () => { feet: number; merc: number } | null;
	url: string;
}

export interface MapScene {
	dispose: () => void;
}

function fallbackShots(THREE: typeof Three, root: Three.Object3D): Shot[] {
	// The playable map only: the 3D skybox around it is far larger.
	const box = new THREE.Box3().setFromObject(
		root.getObjectByName("world") ?? root
	);
	const center = box.getCenter(new THREE.Vector3());
	const size = box.getSize(new THREE.Vector3());
	const from = center
		.clone()
		.add(new THREE.Vector3(size.x * 0.3, size.y * 0.6, size.z * 0.3));
	return [{ fov: 75, position: from.toArray(), target: center.toArray() }];
}

/** Whether a mesh belongs to the map's 3D skybox: the hills, cliffs and far
 * buildings the converter stands at full size around the map. */
function inSkybox(object: Three.Object3D): boolean {
	for (let node: Three.Object3D | null = object; node; node = node.parent) {
		if (node.userData?.sky3d) {
			return true;
		}
	}
	return false;
}

/** The props' baked light: 3 bytes for each vertex of each prop, packed
 * with gzip. Null when it cannot be read; the props then take an even
 * light. */
async function loadPropLight(url: string): Promise<Uint8Array | null> {
	try {
		const response = await fetch(url);
		if (!(response.ok && response.body && "DecompressionStream" in window)) {
			return null;
		}
		const plain = response.body.pipeThrough(new DecompressionStream("gzip"));
		return new Uint8Array(await new Response(plain).arrayBuffer());
	} catch {
		return null;
	}
}

/** The byte of a light as bright as the texture itself, for props whose
 * baked light is missing: the bytes hold the square root of the light over
 * its range of 4. */
const EVEN_LIGHT = 128;

/** Gives a prop its own light. A model is stored once however often it
 * stands on the map, so each standing copy gets a geometry that shares the
 * model's shape and adds its own colours: its node says where its vertices
 * start in the light file (userData.light), and each vertex carries its
 * number in its second texture coordinate, since packing reorders them. */
function lightProp(
	THREE: typeof Three,
	mesh: Three.Mesh,
	propLight: Uint8Array | null
) {
	let start: number | null = null;
	for (let node: Three.Object3D | null = mesh; node; node = node.parent) {
		if (typeof node.userData?.light === "number") {
			start = node.userData.light;
			break;
		}
	}
	const { geometry: shape } = mesh;
	const numbers = shape.getAttribute("uv1");
	const { count } = shape.getAttribute("position");
	const colors = new Uint8Array(count * 3).fill(EVEN_LIGHT);
	if (propLight && start !== null && numbers) {
		for (let i = 0; i < count; i += 1) {
			const from = (start + Math.round(numbers.getX(i))) * 3;
			if (from + 2 < propLight.length) {
				colors[i * 3] = propLight[from] ?? EVEN_LIGHT;
				colors[i * 3 + 1] = propLight[from + 1] ?? EVEN_LIGHT;
				colors[i * 3 + 2] = propLight[from + 2] ?? EVEN_LIGHT;
			}
		}
	}
	const own = new THREE.BufferGeometry();
	own.setIndex(shape.index);
	own.setAttribute("position", shape.getAttribute("position"));
	const uv = shape.getAttribute("uv");
	if (uv) {
		own.setAttribute("uv", uv);
	}
	own.setAttribute("color", new THREE.BufferAttribute(colors, 3, true));
	own.boundingBox = shape.boundingBox;
	own.boundingSphere = shape.boundingSphere;
	mesh.geometry = own;
}

/** The material a map surface is drawn with, by the converter's mark on it
 * (tools/map3d/convert.py). */
function bakedMaterial(
	THREE: typeof Three,
	source: Three.MeshStandardMaterial,
	fog: boolean,
	light: Three.Texture,
	range: number
): Three.Material {
	const extras = source.userData ?? {};
	const common = {
		alphaTest: source.alphaTest,
		color: source.color,
		depthWrite: !source.transparent,
		fog,
		map: source.map,
		side: THREE.DoubleSide,
		transparent: source.transparent,
	};
	if (extras.sky) {
		// The sky's pictures are as the game shows them: no exposure.
		return new THREE.MeshBasicMaterial({
			...common,
			depthTest: false,
			depthWrite: false,
			fog: false,
			toneMapped: false,
		});
	}
	if (extras.additive) {
		// Light shafts and glows add light; drawn solid they are white slabs.
		return new THREE.MeshBasicMaterial({
			...common,
			blending: THREE.AdditiveBlending,
			depthWrite: false,
			transparent: true,
		});
	}
	if (extras.lightmap) {
		// Texture times baked light: the atlas holds the light over its range,
		// and three.js's basic shader divides light maps by pi.
		return new THREE.MeshBasicMaterial({
			...common,
			lightMap: light,
			lightMapIntensity: range * Math.PI,
		});
	}
	if (extras.prop) {
		// Texture times the light baked on the prop's vertices: the colours
		// hold the square root of the light over its range.
		const material = new THREE.MeshBasicMaterial({
			...common,
			vertexColors: true,
		});
		material.onBeforeCompile = (shader) => {
			shader.vertexShader = shader.vertexShader.replace(
				"#include <color_vertex>",
				`#include <color_vertex>
	vColor.rgb = vColor.rgb * vColor.rgb * ${range.toFixed(2)};`
			);
		};
		material.customProgramCacheKey = () => `baked-light:${range}`;
		return material;
	}
	return new THREE.MeshBasicMaterial(common);
}

function dress(
	THREE: typeof Three,
	root: Three.Object3D,
	light: Three.Texture,
	propLight: Uint8Array | null,
	range: number,
	sky: Three.Object3D[]
) {
	// A material is shared by every mesh that uses it (a prop standing fifty
	// times), so each is made once.
	const made = new Map<string, Three.Material>();
	const sources = new Set<Three.Material>();
	root.traverse((child) => {
		const mesh = child as Three.Mesh;
		if (!mesh.isMesh) {
			return;
		}
		const source = mesh.material as Three.MeshStandardMaterial;
		const extras = source.userData ?? {};
		// The 3D skybox stands far past the map's fog; in game it has its own.
		const fog = !(extras.sky3d || inSkybox(mesh));
		sources.add(source);
		if (extras.sky) {
			if (source.map) {
				source.map.wrapS = THREE.ClampToEdgeWrapping;
				source.map.wrapT = THREE.ClampToEdgeWrapping;
			}
			mesh.renderOrder = -10;
			mesh.frustumCulled = false;
			sky.push(mesh);
		} else if (extras.additive) {
			mesh.renderOrder = 5;
		} else if (extras.prop) {
			lightProp(THREE, mesh, propLight);
		}
		const key = `${source.uuid}:${fog}`;
		const material =
			made.get(key) ?? bakedMaterial(THREE, source, fog, light, range);
		made.set(key, material);
		mesh.material = material;
	});
	for (const source of sources) {
		source.dispose();
	}
}

interface Spot {
	/** How much room over the spot, up to the first ceiling. */
	ceiling: number;
	/** The point on the floor the squad's front merc stands on. */
	ground: Three.Vector3;
	/** Which way the camera looks, level. */
	heading: Three.Vector3;
	/** How far back the camera can stand before it is in a wall. */
	room: number;
}

/** The meshes the camera and the squad must not stand in: the map and its
 * props, not the sky, the 3D skybox or light shafts. */
function solidsOf(THREE: typeof Three, root: Three.Object3D): Three.Object3D[] {
	const solids: Three.Object3D[] = [];
	root.traverse((child) => {
		const mesh = child as Three.Mesh;
		const material = mesh.material as Three.Material | undefined;
		if (
			mesh.isMesh &&
			!inSkybox(mesh) &&
			material &&
			material.blending !== THREE.AdditiveBlending &&
			mesh.renderOrder !== -10
		) {
			solids.push(mesh);
		}
	});
	return solids;
}

interface Floor {
	/** Whether it is the map's own ground (a lit world surface), not a prop:
	 * a hatch, a control point's base, a crate or a rock. */
	ground: boolean;
	point: Three.Vector3;
	/** How upright the surface is: 1 is level, 0 a wall. */
	upright: number;
}

interface Rays {
	/** How far a ray goes before it hits something, up to far. */
	clear: (from: Three.Vector3, direction: Three.Vector3, far: number) => number;
	/** What is under a point, or null for nothing within far. */
	floorUnder: (point: Three.Vector3, far?: number) => Floor | null;
	/** What a ray hits first, or null. */
	hit: (
		from: Three.Vector3,
		direction: Three.Vector3,
		far: number
	) => Three.Intersection | null;
}

/** The baked light at a point of the lightmap atlas, 0 (none) to 1 (the
 * most it holds). The atlas is read back once, on the first question. */
function lightReader(light: Three.Texture): (uv: Three.Vector2) => number {
	let data: Uint8ClampedArray | null = null;
	let width = 0;
	let height = 0;
	return (uv) => {
		if (!data) {
			const image = light.image as HTMLImageElement | ImageBitmap;
			({ height, width } = image);
			const canvas = document.createElement("canvas");
			canvas.width = width;
			canvas.height = height;
			const context = canvas.getContext("2d", { willReadFrequently: true });
			if (!(context && width && height)) {
				return 1;
			}
			context.drawImage(image, 0, 0);
			({ data } = context.getImageData(0, 0, width, height));
		}
		const x = Math.min(width - 1, Math.max(0, Math.floor(uv.x * width)));
		const y = Math.min(height - 1, Math.max(0, Math.floor(uv.y * height)));
		const at = (y * width + x) * 4;
		return Math.max(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0) / 255;
	};
}

/** The least baked light a floor needs to be stood on: below it the map's
 * compiler never lit it (a floor sealed under another, out of play), and it
 * draws black. */
const LEAST_FLOOR_LIGHT = 0.04;

function raysOf(
	THREE: typeof Three,
	solids: Three.Object3D[],
	lightAt: (uv: Three.Vector2) => number
): Rays {
	const ray = new THREE.Raycaster();
	const down = new THREE.Vector3(0, -1, 0);
	const normal = new THREE.Vector3();
	const hit = (from: Three.Vector3, direction: Three.Vector3, far: number) => {
		ray.set(from, direction);
		ray.far = far;
		return ray.intersectObjects(solids, false)[0] ?? null;
	};
	const floorOf = (point: Three.Vector3, far: number): Floor | null => {
		const found = hit(point, down, far);
		if (!found?.face) {
			return null;
		}
		normal.copy(found.face.normal).transformDirection(found.object.matrixWorld);
		const material = (found.object as Three.Mesh)
			.material as Three.MeshBasicMaterial;
		return {
			ground: Boolean(
				material.lightMap &&
					found.uv1 &&
					lightAt(found.uv1) >= LEAST_FLOOR_LIGHT
			),
			point: found.point.clone(),
			upright: Math.abs(normal.y),
		};
	};
	// The same rays come up again for each level tried: each is cast once.
	const kept = new Map<string, number>();
	const floors = new Map<string, Floor | null>();
	const keyOf = (point: Three.Vector3, far: number, direction = down) =>
		`${point.x.toFixed(2)},${point.y.toFixed(2)},${point.z.toFixed(2)},${direction.x.toFixed(3)},${direction.y.toFixed(3)},${direction.z.toFixed(3)},${far}`;
	return {
		clear: (from, direction, far) => {
			const key = keyOf(from, far, direction);
			let distance = kept.get(key);
			if (distance === undefined) {
				distance = hit(from, direction, far)?.distance ?? far;
				kept.set(key, distance);
			}
			return distance;
		},
		floorUnder: (point, far = 30) => {
			const key = keyOf(point, far);
			if (!floors.has(key)) {
				floors.set(key, floorOf(point, far));
			}
			return floors.get(key) ?? null;
		},
		hit,
	};
}

/** How level the squad's floor must be, strictest first: the first level
 * any spot of a map passes is used. Up to `misses` floor checks may fail;
 * the rest must be the map's own ground (no hatch, crate or rock), at most
 * `rise` above or below the squad's feet and at least `upright` level, with
 * `side` clear to each side at chest height (a rock or wall beside the
 * squad crowds it), and at most `blocked` of the camera's views to the
 * squad cut by something in front of it (a cart, a railing). */
const LEVELS = [
	{ blocked: 0, misses: 0, rise: 0.05, side: 2.4, upright: 0.98 },
	{ blocked: 0, misses: 1, rise: 0.12, side: 1.8, upright: 0.94 },
	{ blocked: 1, misses: 3, rise: 0.25, side: 1, upright: 0.85 },
	// Last: as the lobby picked before levels, so a map always has a spot.
	{ blocked: 1, misses: 7, rise: 0.35, side: 0, upright: 0.75 },
] as const;
type Level = (typeof LEVELS)[number];

/** Where along a shot's look the squad may stand: just short of what the
 * shot looks at, and two places on the way there. */
const ALONG_LOOK = [1, 0.72, 0.5] as const;
/** How far to each side of a shot's look more places are tried, when none
 * on the look itself is level enough. */
const ASIDE = [3, -3] as const;

interface Start {
	ceiling: number;
	ground: Three.Vector3;
	look: Three.Vector3;
}

/** The places on the map's own level ground a shot looks over (or, with
 * `aside`, that far beside its look), with the room over each. None where
 * the roof is too low for the camera. */
function groundsOf(
	THREE: typeof Three,
	rays: Rays,
	shot: Shot,
	aside = 0
): Start[] {
	const up = new THREE.Vector3(0, 1, 0);
	const from = new THREE.Vector3(...shot.position);
	const look = new THREE.Vector3(...shot.target).sub(from).normalize();
	const beside = new THREE.Vector3(look.z, 0, -look.x).normalize();
	const hit = rays.hit(from, look, 80);
	if (!hit) {
		return [];
	}
	const starts: Start[] = [];
	for (const share of ALONG_LOOK) {
		const along = hit.distance * share - 0.8;
		if (along < 3) {
			continue;
		}
		const probe = from
			.clone()
			.addScaledVector(look, along)
			.addScaledVector(beside, aside)
			.addScaledVector(up, 0.3);
		const floor = rays.floorUnder(probe);
		if (!floor?.ground || floor.upright < 0.94) {
			continue;
		}
		const ceiling = rays.clear(
			floor.point.clone().addScaledVector(up, 0.05),
			up,
			12
		);
		if (ceiling >= 2.4) {
			starts.push({ ceiling, ground: floor.point, look });
		}
	}
	return starts;
}

/** How good a view is from behind a spot along a heading, or null when the
 * camera has no room or the floor is not even. A deep view and open sky
 * (or a high roof) read best, and are the best lit. */
function judge(
	THREE: typeof Three,
	rays: Rays,
	ground: Three.Vector3,
	ceiling: number,
	heading: Three.Vector3,
	yaw: number,
	level: Level
): { room: number; score: number } | null {
	const up = new THREE.Vector3(0, 1, 0);
	const side = new THREE.Vector3().crossVectors(heading, up);
	const chest = ground.clone().addScaledVector(up, 1);
	const probe = new THREE.Vector3();
	// The map's own level ground under every merc of a full squad, its
	// ranks behind and the floor in front: anything else (a step, a slope, a
	// hatch, a ledge) leaves some of them floating or sunk, since they all
	// stand on one level.
	let misses = 0;
	for (const [across, along] of EVEN_PROBES) {
		probe
			.copy(ground)
			.addScaledVector(side, across)
			.addScaledVector(heading, along)
			.addScaledVector(up, 0.6);
		if (!onLevel(rays.floorUnder(probe, 1.5), ground, level)) {
			misses += 1;
			if (misses > level.misses) {
				return null;
			}
		}
	}
	const even = EVEN_PROBES.length - misses;
	// Room behind for the camera (a phone's small squad puts it farther
	// back), and some to the sides for the squad.
	const room = Math.min(
		rays.clear(chest, heading.clone().negate(), MAX_DISTANCE + 0.5),
		rays.clear(
			ground.clone().addScaledVector(up, 1.8),
			heading.clone().negate(),
			MAX_DISTANCE + 0.5
		)
	);
	if (room < NOMINAL_DISTANCE + 0.4) {
		return null;
	}
	const ahead = rays.clear(chest, heading, 40);
	const left = rays.clear(chest, side.clone().negate(), 3);
	const right = rays.clear(chest, side, 3);
	if (Math.min(left, right) < level.side) {
		return null;
	}
	const wide = left + right;
	// Nothing (a desk, a bush, a railing) between the camera and the squad:
	// rays from about where the camera stands to the squad's feet and chests.
	const camera = ground
		.clone()
		.addScaledVector(heading, -NOMINAL_DISTANCE)
		.addScaledVector(up, 1.7);
	const toward = new THREE.Vector3();
	let blocked = 0;
	for (const [across, height] of SIGHT_PROBES) {
		probe
			.copy(ground)
			.addScaledVector(side, across)
			.addScaledVector(up, height);
		toward.subVectors(probe, camera);
		const length = toward.length();
		if (rays.clear(camera, toward.normalize(), length) < length - 0.3) {
			blocked += 1;
		}
	}
	if (blocked > level.blocked) {
		return null;
	}
	// Room just past the squad: a desk, barrier or railing right behind the
	// line reads as standing in it.
	let crowded = 0;
	for (const [across, height] of BEHIND_PROBES) {
		probe
			.copy(ground)
			.addScaledVector(side, across)
			.addScaledVector(up, height);
		if (rays.clear(probe, heading, BEHIND_ROOM) < BEHIND_ROOM) {
			crowded += 1;
		}
	}
	if (crowded > 2) {
		return null;
	}
	const score =
		Math.min(ahead, 30) +
		Math.min(room, MAX_DISTANCE) +
		2 * even +
		wide +
		Math.min(ceiling, 12) -
		Math.abs(yaw) -
		6 * blocked -
		5 * crowded;
	return { room, score };
}

/** Where the view to the squad is checked: across its line, at the feet
 * and at the chest. */
const SIGHT_PROBES: readonly (readonly [number, number])[] = [
	[-2.2, 0.2],
	[-1.1, 0.2],
	[0, 0.2],
	[1.1, 0.2],
	[2.2, 0.2],
	[-1.5, 1],
	[1.5, 1],
];

/** Whether a floor is the map's own ground, on the squad's level. */
function onLevel(
	floor: Floor | null,
	ground: Three.Vector3,
	level: Level
): boolean {
	return Boolean(
		floor?.ground &&
			floor.upright >= level.upright &&
			Math.abs(floor.point.y - ground.y) <= level.rise
	);
}

/** Where the squad's floor is checked, [across, along] from the middle
 * merc's feet: across a full front rank of five, under the ranks behind,
 * and in front toward the camera (a pit or drop there shows as a black
 * hole at their feet). */
const EVEN_PROBES: readonly (readonly [number, number])[] = [
	[0, 0],
	[-1.1, 0],
	[1.1, 0],
	[-2.2, 0],
	[2.2, 0],
	[-1.6, 1.2],
	[0, 1.2],
	[1.6, 1.2],
	[-0.8, 2.3],
	[0.8, 2.3],
	[0, -1.3],
	[-1.6, -1.1],
	[1.6, -1.1],
	[0, -2.6],
];

/** How much open room the squad needs just past its line. */
const BEHIND_ROOM = 2.2;
/** Where that room is checked: across the line, at knee and chest height. */
const BEHIND_PROBES: readonly (readonly [number, number])[] = [
	[-1.5, 0.45],
	[0, 0.45],
	[1.5, 0.45],
	[-1.5, 1.1],
	[0, 1.1],
	[1.5, 1.1],
];

/** The spots among some places that pass a level, each place tried at a
 * few turns around its shot's heading; null once the lobby moved on. */
async function judgeAll(
	THREE: typeof Three,
	rays: Rays,
	starts: readonly Start[],
	level: Level,
	alive: () => boolean
): Promise<(Spot & { score: number })[] | null> {
	const found: (Spot & { score: number })[] = [];
	for (const start of starts) {
		const base = Math.atan2(start.look.x, start.look.z);
		// A few thousand rays in all: a pause between places keeps each step
		// short, so the lobby never stalls while the map loads.
		// biome-ignore lint/performance/noAwaitInLoops: the pause is the point
		await new Promise((resolve) => setTimeout(resolve, 0));
		if (!alive()) {
			return null;
		}
		for (const yaw of YAWS) {
			const heading = new THREE.Vector3(
				Math.sin(base + yaw),
				0,
				Math.cos(base + yaw)
			);
			const judged = judge(
				THREE,
				rays,
				start.ground,
				start.ceiling,
				heading,
				yaw,
				level
			);
			if (judged !== null) {
				found.push({
					ceiling: start.ceiling,
					ground: start.ground,
					heading,
					room: judged.room,
					score: judged.score,
				});
			}
		}
	}
	return found;
}

/** The patch of open, flat floor the squad stands on, from the map's
 * spectator shots: where each shot looks it finds the floor, then tries a
 * few turns around the shot's heading (judge). It answers up to three
 * spots close to the best; the mission picks one. */
async function findSpots(
	THREE: typeof Three,
	root: Three.Object3D,
	light: Three.Texture,
	shots: readonly Shot[],
	alive: () => boolean
): Promise<Spot[]> {
	const rays = raysOf(THREE, solidsOf(THREE, root), lightReader(light));
	const shown = shots.slice(0, 8);
	const starts = shown.flatMap((shot) => groundsOf(THREE, rays, shot));
	let besides: Start[] | null = null;
	const found: (Spot & { score: number })[] = [];
	// The strictest level any place passes: first the places each shot looks
	// at, then places beside them.
	for (const level of LEVELS) {
		for (const round of [0, 1]) {
			if (round === 1) {
				besides ??= shown.flatMap((shot) =>
					ASIDE.flatMap((aside) => groundsOf(THREE, rays, shot, aside))
				);
			}
			// biome-ignore lint/performance/noAwaitInLoops: one level at a time
			const more = await judgeAll(
				THREE,
				rays,
				round === 0 ? starts : (besides ?? []),
				level,
				alive
			);
			if (more === null) {
				return [];
			}
			found.push(...more);
			if (found.length > 0) {
				break;
			}
		}
		if (found.length > 0) {
			break;
		}
	}
	found.sort((a, b) => b.score - a.score);
	const best = found[0]?.score ?? 0;
	return found
		.filter((spot) => spot.score >= best * 0.8)
		.slice(0, 3)
		.map((spot) => ({
			ceiling: spot.ceiling,
			ground: spot.ground,
			heading: spot.heading,
			room: spot.room,
		}));
}

/** The good spots of a map, worked out once per map and kept. */
async function spotsOf(
	THREE: typeof Three,
	root: Three.Object3D,
	light: Three.Texture,
	shots: readonly Shot[],
	url: string,
	alive: () => boolean
): Promise<Spot[]> {
	const key = `renown:map-spots:v5:${url}`;
	try {
		const kept = JSON.parse(localStorage.getItem(key) ?? "null") as
			| { ceiling: number; ground: number[]; heading: number[]; room: number }[]
			| null;
		if (Array.isArray(kept)) {
			return kept.map((spot) => ({
				ceiling: spot.ceiling,
				ground: new THREE.Vector3().fromArray(spot.ground),
				heading: new THREE.Vector3().fromArray(spot.heading),
				room: spot.room,
			}));
		}
	} catch {
		// No storage or an old entry: work it out again.
	}
	const spots = await findSpots(THREE, root, light, shots, alive);
	if (alive()) {
		try {
			localStorage.setItem(
				key,
				JSON.stringify(
					spots.map((spot) => ({
						ceiling: spot.ceiling,
						ground: spot.ground.toArray(),
						heading: spot.heading.toArray(),
						room: spot.room,
					}))
				)
			);
		} catch {
			// Full or blocked storage: it is worked out again next time.
		}
	}
	return spots;
}

/** The game's auto exposure, in its own numbers: the brightest 2% of the
 * view should sit at 60% light (mat_tonemap_percent_bright_pixels and
 * _target), and the whole view should average at least 3%
 * (mat_tonemap_min_avglum). */
const BRIGHT_SHARE = 0.02;
const BRIGHT_TARGET = 0.6;
const LEAST_AVERAGE = 0.03;
/** The game's exposure range when a map sets none (mat_autoexposure_min
 * and _max). */
const GAME_RANGE: [number, number] = [0.5, 2];

/** Source maps are made for the game's auto exposure, which brightens a
 * dark cave and calms a sunny yard, inside the range each map sets. This
 * meters the view once, small, without its sky and before the exposure,
 * and answers the exposure the game would settle on. */
function meter(
	THREE: typeof Three,
	renderer: Three.WebGLRenderer,
	scene: Three.Scene,
	camera: Three.Camera,
	sky: Three.Object3D[],
	range: [number, number]
): number {
	const [low, high] = range;
	const even = Math.min(high, Math.max(low, 1));
	const width = 96;
	const height = 54;
	const target = new THREE.WebGLRenderTarget(width, height, {
		type: THREE.FloatType,
	});
	const { background } = scene;
	const alpha = renderer.getClearAlpha();
	try {
		// Only what the map lights is metered: the sky and the empty
		// background stay clear (alpha 0).
		scene.background = null;
		renderer.setClearAlpha(0);
		for (const piece of sky) {
			piece.visible = false;
		}
		renderer.setRenderTarget(target);
		renderer.clear();
		renderer.render(scene, camera);
		const pixels = new Float32Array(width * height * 4);
		renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
		const lights: number[] = [];
		let sum = 0;
		for (let i = 0; i < pixels.length; i += 4) {
			if ((pixels[i + 3] ?? 0) < 0.5) {
				continue;
			}
			const light =
				0.2126 * (pixels[i] ?? 0) +
				0.7152 * (pixels[i + 1] ?? 0) +
				0.0722 * (pixels[i + 2] ?? 0);
			lights.push(light);
			sum += light;
		}
		if (lights.length < width * height * 0.05) {
			return even;
		}
		lights.sort((a, b) => a - b);
		const bright =
			lights[Math.floor((lights.length - 1) * (1 - BRIGHT_SHARE))] ?? 0;
		const average = sum / lights.length;
		const wanted = Math.max(
			BRIGHT_TARGET / Math.max(bright, 0.0001),
			LEAST_AVERAGE / Math.max(average, 0.0001)
		);
		return Math.min(high, Math.max(low, wanted));
	} catch {
		return even;
	} finally {
		for (const piece of sky) {
			piece.visible = true;
		}
		scene.background = background;
		renderer.setClearAlpha(alpha);
		renderer.setRenderTarget(null);
		target.dispose();
	}
}

export async function startMapScene(
	canvas: HTMLCanvasElement,
	options: MapSceneOptions
): Promise<MapScene> {
	const { GLTFLoader, MeshoptDecoder, THREE } = await loadMercKit();
	// The maps are packed with gltfpack (meshopt), like the merc models.
	const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
	const [gltf, light, propLight] = await Promise.all([
		loader.loadAsync(options.url),
		new THREE.TextureLoader().loadAsync(options.lightUrl),
		loadPropLight(options.propLightUrl),
	]);
	// A map the lobby moved on from while it loaded is never drawn. The canvas
	// has one WebGL context: a late renderer drawing into it and then freeing
	// its textures left the next map's baked light black.
	if (options.cancelled?.()) {
		freeMeshes(THREE, gltf.scene);
		light.dispose();
		return { dispose: () => undefined };
	}

	const renderer = new THREE.WebGLRenderer({
		antialias: true,
		canvas,
		powerPreference: "low-power",
	});
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	// As the game shows it: light times exposure, cut off at white. No film
	// curve, which the game does not have and which shifts TF2's colours.
	renderer.toneMapping = THREE.LinearToneMapping;
	// Set for each view by meter(), below.
	renderer.toneMappingExposure = 1;

	const root = gltf.scene;
	const removers: (() => void)[] = [];
	const dispose = () => {
		for (const remove of removers) {
			remove();
		}
		freeMeshes(THREE, root);
		renderer.dispose();
	};

	light.colorSpace = THREE.SRGBColorSpace;
	light.flipY = false;
	light.channel = 1;
	light.needsUpdate = true;

	const scene = new THREE.Scene();
	const info = (root.userData ?? {}) as SceneInfo;
	const sky: Three.Object3D[] = [];
	const lit = info.light;
	dress(THREE, root, light, propLight, lit?.range ?? 2, sky);
	scene.add(root);

	const exposures: [number, number] = [
		lit?.exposure?.[0] ?? GAME_RANGE[0],
		lit?.exposure?.[1] ?? GAME_RANGE[1],
	];
	let fog: Three.Fog | null = null;
	if (lit?.fog) {
		const color = new THREE.Color(...lit.fog.color);
		fog = new THREE.Fog(
			color,
			lit.fog.start,
			Math.max(lit.fog.end, lit.fog.start + 1)
		);
		scene.fog = fog;
		scene.background = color;
	}

	const shots = info.cameras?.length
		? info.cameras
		: fallbackShots(THREE, root);
	const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 2000);
	scene.updateMatrixWorld(true);
	let disposed = false;
	removers.push(() => {
		disposed = true;
	});
	const spots = await spotsOf(
		THREE,
		root,
		light,
		shots,
		options.url,
		() => !disposed
	);
	if (disposed) {
		return { dispose };
	}
	const spot =
		spots[Math.abs(options.firstShot) % Math.max(1, spots.length)] ?? null;

	// Where the camera stands for the squad's current size on screen: back
	// from the spot by the distance that gives a merc its height in pixels,
	// up by the height that puts the spot on the squad's feet line under
	// the stage's tilt.
	const aim = new THREE.Vector3();
	const up = new THREE.Vector3(0, 1, 0);
	let placed = "";
	const place = () => {
		const width = canvas.clientWidth || 1;
		const height = canvas.clientHeight || 1;
		const stage = options.stage() ?? NO_STAGE;
		const key = `${width}x${height}:${stage.feet.toFixed(3)}:${stage.merc.toFixed(3)}`;
		if (key === placed) {
			return false;
		}
		placed = key;
		renderer.setSize(width, height, false);
		camera.aspect = width / height;
		if (spot) {
			const focal = 0.5 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
			const { feet } = stage;
			const distance =
				stage.merc > 0
					? Math.min(
							MAX_DISTANCE,
							spot.room - 0.3,
							Math.max(1.6, (MERC_UNITS * focal) / stage.merc)
						)
					: NOMINAL_DISTANCE;
			const below = TILT + Math.atan((feet - 0.5) / focal);
			// At least chest high: where the feet line is high on the canvas (a
			// phone), the tilt alone would put the camera on the ground.
			const rise = Math.min(
				spot.ceiling - 0.2,
				Math.max(MIN_RISE, distance * Math.tan(below))
			);
			// Where the spot falls with that height, and the shift of the frame
			// (as a lens shifts, so verticals stay upright) that puts it on the
			// feet line instead.
			const falls = 0.5 + Math.tan(Math.atan(rise / distance) - TILT) * focal;
			camera.setViewOffset(
				width,
				height,
				0,
				Math.round((falls - feet) * height),
				width,
				height
			);
			camera.position
				.copy(spot.ground)
				.addScaledVector(spot.heading, -distance)
				.addScaledVector(up, rise);
			// The fog is measured from the camera. Where the squad is small (a
			// phone) the camera stands farther back, so the fog moves back with
			// it: the squad's patch is as clear as at the nominal distance.
			if (fog && lit?.fog) {
				const back = Math.max(0, distance - NOMINAL_DISTANCE);
				fog.near = lit.fog.start + back;
				fog.far = Math.max(lit.fog.end, lit.fog.start + 1) + back;
			}
			aim
				.copy(camera.position)
				.add(spot.heading)
				.addScaledVector(up, -Math.tan(TILT));
		} else {
			camera.clearViewOffset();
			const shot = shots[0] as Shot;
			camera.position.set(...shot.position);
			aim.set(...shot.target);
		}
		camera.updateProjectionMatrix();
		camera.lookAt(aim);
		for (const piece of sky) {
			piece.position.copy(camera.position);
			piece.scale.setScalar(900);
		}
		return true;
	};

	// Nothing moves, so a frame is drawn only when the canvas or the squad
	// changes size (a merc joins, the window is resized).
	let metered = "";
	const draw = () => {
		if (!place()) {
			return;
		}
		const view = camera.position
			.toArray()
			.map((v) => v.toFixed(1))
			.join();
		if (view !== metered) {
			metered = view;
			renderer.toneMappingExposure = meter(
				THREE,
				renderer,
				scene,
				camera,
				sky,
				exposures
			);
			canvas.dataset.exposure = renderer.toneMappingExposure.toFixed(2);
		}
		renderer.render(scene, camera);
	};
	const observer = new ResizeObserver(draw);
	observer.observe(canvas);
	removers.push(() => observer.disconnect());
	const watch = window.setInterval(draw, 500);
	removers.push(() => window.clearInterval(watch));
	draw();
	options.onFade(true);
	return { dispose };
}
