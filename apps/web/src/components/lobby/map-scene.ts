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
// squad stands: the map's spot fixed by hand (lobby-spots.ts, checked
// against the map's geometry for every squad size), or on a map without
// one, the converter's spectator shots say where the open parts of the map
// are and which way they look, and from those the scene picks a patch of
// open, flat ground with a view past it (rays against the world, once, on
// load). The camera then stands behind that spot at the height, tilt and
// distance that make the map's floor meet the squad's feet at their own
// line and scale (the squad stage's 9 degree tilt, lineup-stage.ts), so
// the mercs stand on the map, not on a deck.
//
// The parts: map-scene-dress.ts draws each surface with its baked light,
// map-scene-spots.ts finds the squad's spot (a fixed one with
// map-scene-fixed.ts, else a search with map-scene-rays.ts), and
// map-scene-meter.ts sets the exposure.
//
// No React here: map-backdrop.tsx mounts it on a canvas.

import type * as Three from "three";

import { modelFiles } from "@/lib/model-files";

import { freeMeshes, loadMercKit } from "../portal/merc-stage-kit";
import { dress, loadPropLight } from "./map-scene-dress";
import { GAME_RANGE, meter } from "./map-scene-meter";
import {
	MAX_DISTANCE,
	NOMINAL_DISTANCE,
	type Shot,
	spotsOf,
} from "./map-scene-spots";

/** The squad stage looks down this much (lineup-stage-sizes.ts STAGE_TILT). */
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

export async function startMapScene(
	canvas: HTMLCanvasElement,
	options: MapSceneOptions
): Promise<MapScene> {
	const { GLTFLoader, MeshoptDecoder, THREE } = await loadMercKit();
	// The maps are packed with gltfpack (meshopt), like the merc models.
	const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
	const [gltf, light, propLight] = await Promise.all([
		// The map, downloaded with tries and logged.
		modelFiles(loader).loadAsync(options.url),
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
