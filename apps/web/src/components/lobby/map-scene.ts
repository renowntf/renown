// The lobby's live map: the real TF2 map of the mission on the order sheet,
// in 3D behind the squad. tools/map3d converts each map into a .glb (the
// world, its props and sky, its spectator cameras) and a lightmap atlas, so
// the map is lit exactly as in game with no lights to work out here: world
// surfaces are their texture times the baked light, props take the map's
// sun and ambient.
//
// The camera takes the map's own spectator shots, the most open first (the
// converter drops the ones that face a wall), one after another: it holds
// each for SHOT_SECONDS while it creeps forward and turns a little, then
// dips to black and cuts to the next. It also leans toward the mouse. With
// reduced motion it holds the first shot still.
//
// No React here: map-backdrop.tsx mounts it on a canvas.

import type * as Three from "three";

import { freeMeshes, loadMercKit } from "../portal/merc-stage-kit";

const SHOT_SECONDS = 22;
const CUT_SECONDS = 0.7;
/** How far the camera creeps along its view in one shot, in scene units
 * (50 map units each). */
const CREEP = 1.4;
const FPS = 30;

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
	/** Which spectator shot to start on, so each mission opens on its own. */
	firstShot: number;
	/** How far down the canvas the camera's centre stands, 0.5 for the
	 * middle: the lobby's deck and order sheet cover the lower part. */
	horizon: () => number;
	lightUrl: string;
	/** Called once the first frame is drawn, and on each dip to black. */
	onFade: (visible: boolean) => void;
	still: boolean;
	url: string;
}

export interface MapScene {
	dispose: () => void;
}

function fallbackShots(THREE: typeof Three, root: Three.Object3D): Shot[] {
	const box = new THREE.Box3().setFromObject(root);
	const center = box.getCenter(new THREE.Vector3());
	const size = box.getSize(new THREE.Vector3());
	const from = center
		.clone()
		.add(new THREE.Vector3(size.x * 0.3, size.y * 0.6, size.z * 0.3));
	return [{ fov: 75, position: from.toArray(), target: center.toArray() }];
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

export async function startMapScene(
	canvas: HTMLCanvasElement,
	options: MapSceneOptions
): Promise<MapScene> {
	const { GLTFLoader, MeshoptDecoder, THREE } = await loadMercKit();
	const renderer = new THREE.WebGLRenderer({
		antialias: true,
		canvas,
		powerPreference: "low-power",
	});
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.toneMappingExposure = 1.15;

	let disposed = false;
	let frame = 0;
	let root: Three.Object3D | null = null;
	const removers: (() => void)[] = [];
	const dispose = () => {
		disposed = true;
		cancelAnimationFrame(frame);
		for (const remove of removers) {
			remove();
		}
		if (root) {
			freeMeshes(THREE, root);
		}
		renderer.dispose();
	};

	// The maps are packed with gltfpack (meshopt), like the merc models.
	const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
	const [gltf, light] = await Promise.all([
		loader.loadAsync(options.url),
		new THREE.TextureLoader().loadAsync(options.lightUrl),
	]).catch((error: unknown) => {
		dispose();
		throw error;
	});
	if (disposed) {
		return { dispose };
	}
	light.colorSpace = THREE.SRGBColorSpace;
	light.flipY = false;
	light.channel = 1;
	light.needsUpdate = true;

	const scene = new THREE.Scene();
	root = gltf.scene;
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
	if (lit?.fog) {
		const color = new THREE.Color(...lit.fog.color);
		scene.fog = new THREE.Fog(
			color,
			lit.fog.start,
			Math.max(lit.fog.end, lit.fog.start + 1)
		);
		scene.background = color;
	}

	const shots = info.cameras?.length
		? info.cameras
		: fallbackShots(THREE, root);
	const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 2000);
	const pointer = { tx: 0, ty: 0, x: 0, y: 0 };
	const onPointer = (event: PointerEvent) => {
		pointer.tx = (event.clientX / window.innerWidth) * 2 - 1;
		pointer.ty = (event.clientY / window.innerHeight) * 2 - 1;
	};
	if (!options.still) {
		window.addEventListener("pointermove", onPointer, { passive: true });
		removers.push(() => window.removeEventListener("pointermove", onPointer));
	}

	// The deck and, on a phone, the order sheet cover the lower part of the
	// lobby, so the camera's centre moves up to where the map shows: the
	// canvas draws the lower part of a taller view (`stretch` times taller).
	let stretch = 1;
	const resize = () => {
		const width = canvas.clientWidth || 1;
		const height = canvas.clientHeight || 1;
		renderer.setSize(width, height, false);
		const horizon = Math.min(0.5, Math.max(0.12, options.horizon()));
		stretch = 2 * (1 - horizon);
		const full = height * stretch;
		camera.aspect = width / full;
		camera.setViewOffset(width, full, 0, full - height, width, height);
		camera.updateProjectionMatrix();
		// Resizing clears the canvas: draw again now, not on the next tick.
		renderer.render(scene, camera);
	};
	const observer = new ResizeObserver(resize);
	observer.observe(canvas);
	removers.push(() => observer.disconnect());
	resize();

	const from = new THREE.Vector3();
	const to = new THREE.Vector3();
	const forward = new THREE.Vector3();
	const side = new THREE.Vector3();
	const up = new THREE.Vector3(0, 1, 0);
	// The converter ranks shots, most open first (tools/map3d/shots.py):
	// each mission opens on one of the best three.
	let shotIndex = Math.abs(options.firstShot) % Math.min(3, shots.length);
	let shotStart = performance.now();
	let shown = false;
	let wasVisible = false;
	let last = 0;

	const place = (now: number) => {
		const shot = shots[shotIndex] as Shot;
		const t = options.still
			? 0
			: Math.min(1, (now - shotStart) / 1000 / SHOT_SECONDS);
		from.set(...shot.position);
		to.set(...shot.target);
		forward.subVectors(to, from).normalize();
		side.crossVectors(forward, up).normalize();
		const ease = t * t * (3 - 2 * t);
		camera.position.copy(from).addScaledVector(forward, CREEP * ease);
		// A slow turn across the shot, plus a lean toward the mouse.
		pointer.x += (pointer.tx - pointer.x) * 0.04;
		pointer.y += (pointer.ty - pointer.y) * 0.04;
		const sway = options.still ? 0 : (ease - 0.5) * 1.6;
		to.addScaledVector(side, sway + pointer.x * 1.2).addScaledVector(
			up,
			-pointer.y * 0.6
		);
		// The shot's field of view is for the canvas; the taller view it is
		// cut from needs that much more.
		const fov = Math.min(80, Math.max(55, shot.fov * 0.8));
		camera.fov =
			THREE.MathUtils.radToDeg(
				Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) * stretch)
			) * 2;
		camera.updateProjectionMatrix();
		camera.lookAt(to);
		for (const piece of sky) {
			piece.position.copy(camera.position);
			piece.scale.setScalar(900);
		}
		if (!options.still && t >= 1) {
			shotIndex = (shotIndex + 1) % shots.length;
			shotStart = now;
		}
	};

	const loop = (now: number) => {
		frame = requestAnimationFrame(loop);
		if (document.hidden || now - last < 1000 / FPS - 2) {
			return;
		}
		last = now;
		const elapsed = (now - shotStart) / 1000;
		place(now);
		renderer.render(scene, camera);
		let visible = true;
		if (!options.still && shots.length > 1) {
			visible = elapsed < SHOT_SECONDS - CUT_SECONDS && elapsed > 0.05;
		}
		if (!shown || visible !== wasVisible) {
			shown = true;
			wasVisible = visible;
			options.onFade(visible);
		}
	};
	frame = requestAnimationFrame(loop);
	return { dispose };
}
