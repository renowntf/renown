// The lobby's live map: the real TF2 map of the mission on the order sheet,
// in 3D behind the squad. tools/map3d converts each map into a .glb (the
// world, its props, the bomb hatch and other model entities, its 3D skybox
// and sky, its spectator cameras) and a lightmap atlas, so
// the map is lit exactly as in game with no lights to work out here: world
// surfaces are their texture times the baked light, props take the map's
// sun and ambient.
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
		ambient: [number, number, number];
		direction: [number, number, number];
		fog: { color: [number, number, number]; end: number; start: number } | null;
		sun: [number, number, number];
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

function dress(
	THREE: typeof Three,
	root: Three.Object3D,
	light: Three.Texture,
	sky: Three.Object3D[]
) {
	root.traverse((child) => {
		const mesh = child as Three.Mesh;
		if (!mesh.isMesh) {
			return;
		}
		const source = mesh.material as Three.MeshStandardMaterial;
		const extras = source.userData ?? {};
		const common = {
			alphaTest: source.alphaTest,
			color: source.color,
			depthWrite: !source.transparent,
			// The 3D skybox stands far past the map's fog; in game it has its own.
			fog: !(extras.sky3d || inSkybox(mesh)),
			map: source.map,
			side: THREE.DoubleSide,
			transparent: source.transparent,
		};
		if (extras.sky) {
			mesh.material = new THREE.MeshBasicMaterial({
				...common,
				depthTest: false,
				depthWrite: false,
				fog: false,
			});
			if (source.map) {
				source.map.wrapS = THREE.ClampToEdgeWrapping;
				source.map.wrapT = THREE.ClampToEdgeWrapping;
			}
			mesh.renderOrder = -10;
			mesh.frustumCulled = false;
			sky.push(mesh);
		} else if (extras.additive) {
			// Light shafts and glows add light; drawn solid they are white slabs.
			mesh.material = new THREE.MeshBasicMaterial({
				...common,
				blending: THREE.AdditiveBlending,
				depthWrite: false,
				transparent: true,
			});
			mesh.renderOrder = 5;
		} else if (extras.lightmap) {
			// Texture times baked light: the atlas holds half the light (see
			// tools/map3d/convert.py), and three.js's basic shader divides
			// light maps by pi.
			mesh.material = new THREE.MeshBasicMaterial({
				...common,
				lightMap: light,
				lightMapIntensity: 2 * Math.PI,
			});
		} else if (extras.prop) {
			mesh.material = new THREE.MeshLambertMaterial(common);
		} else {
			mesh.material = new THREE.MeshBasicMaterial(common);
		}
		source.dispose();
	});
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

interface Rays {
	/** How far a ray goes before it hits something, up to far. */
	clear: (from: Three.Vector3, direction: Three.Vector3, far: number) => number;
	/** The floor under a point (a face that faces up), or null. */
	floorUnder: (point: Three.Vector3, far?: number) => Three.Vector3 | null;
	/** What a ray hits first, or null. */
	hit: (
		from: Three.Vector3,
		direction: Three.Vector3,
		far: number
	) => Three.Intersection | null;
}

function raysOf(THREE: typeof Three, solids: Three.Object3D[]): Rays {
	const ray = new THREE.Raycaster();
	const down = new THREE.Vector3(0, -1, 0);
	const normal = new THREE.Vector3();
	const hit = (from: Three.Vector3, direction: Three.Vector3, far: number) => {
		ray.set(from, direction);
		ray.far = far;
		return ray.intersectObjects(solids, false)[0] ?? null;
	};
	return {
		clear: (from, direction, far) => hit(from, direction, far)?.distance ?? far,
		floorUnder: (point, far = 30) => {
			const found = hit(point, down, far);
			if (!found?.face) {
				return null;
			}
			normal
				.copy(found.face.normal)
				.transformDirection(found.object.matrixWorld);
			return Math.abs(normal.y) > 0.75 ? found.point.clone() : null;
		},
		hit,
	};
}

/** Where the squad stands at the end of a shot's look: the floor where it
 * looks, or just short of the wall it looks at. Null with no floor there,
 * or too low a roof for the camera. */
function groundOf(
	THREE: typeof Three,
	rays: Rays,
	shot: Shot
): { ceiling: number; ground: Three.Vector3; look: Three.Vector3 } | null {
	const up = new THREE.Vector3(0, 1, 0);
	const from = new THREE.Vector3(...shot.position);
	const look = new THREE.Vector3(...shot.target).sub(from).normalize();
	const hit = rays.hit(from, look, 80);
	if (!hit) {
		return null;
	}
	const probe = hit.point
		.clone()
		.addScaledVector(look, -0.8)
		.addScaledVector(up, 0.3);
	const ground = rays.floorUnder(probe);
	if (!ground) {
		return null;
	}
	const ceiling = rays.clear(ground.clone().addScaledVector(up, 0.05), up, 12);
	return ceiling < 2.4 ? null : { ceiling, ground, look };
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
	yaw: number
): { room: number; score: number } | null {
	const up = new THREE.Vector3(0, 1, 0);
	const side = new THREE.Vector3().crossVectors(heading, up);
	const chest = ground.clone().addScaledVector(up, 1);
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
	const wide =
		Math.min(3, rays.clear(chest, side, 3)) +
		Math.min(3, rays.clear(chest, side.clone().negate(), 3));
	// Even floor under the squad's line and in front of it.
	const probe = new THREE.Vector3();
	let even = 0;
	for (const [across, along] of EVEN_PROBES) {
		probe
			.copy(ground)
			.addScaledVector(side, across)
			.addScaledVector(heading, along)
			.addScaledVector(up, 0.6);
		const under = rays.floorUnder(probe, 1.5);
		if (under && Math.abs(under.y - ground.y) < 0.25) {
			even += 1;
		}
	}
	if (even < 4) {
		return null;
	}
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
	if (blocked > 1) {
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
		3 * even +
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
	[-1.5, 0.2],
	[0, 0.2],
	[1.5, 0.2],
	[-1.5, 1],
	[1.5, 1],
];

/** Where the squad's floor is checked: across its line, past it and in
 * front of it toward the camera (a pit or drop there shows as a black hole
 * at their feet). */
const EVEN_PROBES: readonly (readonly [number, number])[] = [
	[-1.2, 0],
	[1.2, 0],
	[0, 1.5],
	[0, -1.5],
	[-1.2, -1.2],
	[1.2, -1.2],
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

/** The patch of open, flat floor the squad stands on, from the map's
 * spectator shots: where each shot looks it finds the floor, then tries a
 * few turns around the shot's heading (judge). It answers up to three
 * spots close to the best; the mission picks one. */
async function findSpots(
	THREE: typeof Three,
	root: Three.Object3D,
	shots: readonly Shot[],
	alive: () => boolean
): Promise<Spot[]> {
	const rays = raysOf(THREE, solidsOf(THREE, root));
	const found: (Spot & { score: number })[] = [];
	for (const shot of shots.slice(0, 8)) {
		const start = groundOf(THREE, rays, shot);
		if (!start) {
			continue;
		}
		const base = Math.atan2(start.look.x, start.look.z);
		for (const yaw of YAWS) {
			// A few thousand rays in all: a pause between turns keeps each
			// step short, so the lobby never stalls while the map loads.
			// biome-ignore lint/performance/noAwaitInLoops: the pause is the point
			await new Promise((resolve) => setTimeout(resolve, 0));
			if (!alive()) {
				return [];
			}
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
				yaw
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
	shots: readonly Shot[],
	url: string,
	alive: () => boolean
): Promise<Spot[]> {
	const key = `renown:map-spots:v4:${url}`;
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
	const spots = await findSpots(THREE, root, shots, alive);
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

/** Linear light the metered view should average: a little over middle
 * grey, as Source's auto exposure aims for. */
const KEY = 0.2;

/** Source maps are made for the game's auto exposure, which brightens a
 * dark cave and calms a sunny yard. This meters the view once, small and
 * before tone mapping, and answers the exposure that brings its average
 * (geometric mean) light to KEY, kept to a sane range. */
function meter(
	THREE: typeof Three,
	renderer: Three.WebGLRenderer,
	scene: Three.Scene,
	camera: Three.Camera
): number {
	const width = 64;
	const height = 36;
	const target = new THREE.WebGLRenderTarget(width, height, {
		type: THREE.FloatType,
	});
	try {
		renderer.setRenderTarget(target);
		renderer.render(scene, camera);
		const pixels = new Float32Array(width * height * 4);
		renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
		let sum = 0;
		for (let i = 0; i < pixels.length; i += 4) {
			const light =
				0.2126 * (pixels[i] ?? 0) +
				0.7152 * (pixels[i + 1] ?? 0) +
				0.0722 * (pixels[i + 2] ?? 0);
			sum += Math.log(0.001 + light);
		}
		const average = Math.exp(sum / (width * height));
		return Math.min(2.6, Math.max(1, KEY / average));
	} catch {
		return 1.35;
	} finally {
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
	const [gltf, light] = await Promise.all([
		loader.loadAsync(options.url),
		new THREE.TextureLoader().loadAsync(options.lightUrl),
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
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.toneMappingExposure = 1.35;
	// Set again for each view by meter(), below.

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
	dress(THREE, root, light, sky);
	scene.add(root);

	const lit = info.light;
	const sun = new THREE.DirectionalLight(
		new THREE.Color(...(lit?.sun ?? [1, 0.95, 0.85])),
		2.2
	);
	sun.position.set(...(lit?.direction ?? [0.4, 1, 0.3]));
	const ambient = new THREE.HemisphereLight(
		new THREE.Color(...(lit?.ambient ?? [0.45, 0.5, 0.6])),
		0x4a_3a_2a,
		1.6
	);
	scene.add(sun, ambient);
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
	const spots = await spotsOf(THREE, root, shots, options.url, () => !disposed);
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
			renderer.toneMappingExposure = meter(THREE, renderer, scene, camera);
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
