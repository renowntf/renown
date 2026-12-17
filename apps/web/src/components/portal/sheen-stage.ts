// Killstreak sheens in 3D: TF2's own weapon models, with the sheen passing
// over them in the sheen's colour, the way a Specialized Killstreak weapon
// shines in the game: the gun keeps its own paint, and every few seconds a
// narrow, glossy streak of the colour runs along it (sheen-shader.ts). Each
// sheen is shown on its own weapon (sheen-weapons.ts).
//
// Every sheen on the page shares one hidden WebGL canvas. Each tile is a
// plain 2D canvas: the gun is drawn for one tile at a time and the picture is
// copied across. Browsers cap live WebGL contexts, and a Locker shelf alone
// holds eight sheens.

import type * as Three from "three";

import { modelFiles } from "@/lib/model-files";
import { createLighting } from "@/lib/tf-stage/lighting";
import {
	freeMeshes,
	hasWebGL,
	loadMercKit,
	lowPowerDevice,
	materialsOf,
} from "./merc-stage-kit";
import { addSheen, type SheenUniforms } from "./sheen-shader";

/** One pass of the sheen and the rest after it, in seconds. */
const PERIOD = 3;
/** The share of a period the sheen spends crossing the gun: about a second,
 * then the gun rests in its stock paint, as in the game. */
const SWEEP = 0.36;
/** How far past each end of the gun the sheen starts and stops (the gun is
 * one unit long, centred). */
const REACH = 0.7;
/** Each tile runs a little later than the one before it, so a shelf of
 * sheens ripples instead of blinking as one. */
const STAGGER = 0.11;
/** Where a still sheen rests: just past the middle, on the receiver. */
const STILL_AT = 0.08;
const STILL_POWER = 0.8;
/** The gun's turn on the tile: muzzle up and toward the viewer. */
const GUN_TILT = 0.2;
const GUN_YAW = -0.42;
/** How far the gun sways about its rest, in radians. */
const SWAY = 0.1;
const FOV = 20;

export interface SheenTile {
	dispose: () => void;
}

export interface SheenOptions {
	/** The sheen's colour. Two colours take turns, one pass each: Team Shine. */
	colors: readonly string[];
	/** Called when the 3D gun cannot be drawn: keep the flat drawing. */
	onFail: () => void;
	/** Called when the tile has its first picture. */
	onReady: () => void;
	/** One still picture, mid-pass: reduced motion. */
	still: boolean;
	/** The weapon's model: TF2's c_model, as tools/tf-loadout converts it. */
	weapon: string;
}

interface Tile {
	canvas: HTMLCanvasElement;
	colors: Three.Color[] | null;
	context: CanvasRenderingContext2D;
	/** The size the still picture was drawn at, to redraw after a resize. */
	drawn: string;
	gun: Three.Group | null;
	options: SheenOptions;
	order: number;
	ready: boolean;
	visible: boolean;
}

interface Rig {
	camera: Three.PerspectiveCamera;
	dispose: () => void;
	/** Each weapon is loaded once, however many tiles show it. */
	gun: (url: string) => Promise<Three.Group | null>;
	renderer: Three.WebGLRenderer;
	scene: Three.Scene;
	uniforms: SheenUniforms;
}

const tiles = new Set<Tile>();
let rig: Promise<Rig | null> | null = null;
let live: Rig | null = null;
let frame = 0;
let nextOrder = 0;
let watcher: IntersectionObserver | null = null;
const byCanvas = new WeakMap<Element, Tile>();

/** Turns the loaded gun so it lies along X, one unit long, centred. */
function layGun(THREE: typeof Three, model: Three.Object3D): Three.Group {
	model.updateMatrixWorld(true);
	model.traverse((child) => {
		const skinned = child as Three.SkinnedMesh;
		if (skinned.isSkinnedMesh) {
			skinned.computeBoundingBox();
		}
	});
	const box = new THREE.Box3().setFromObject(model);
	const size = box.getSize(new THREE.Vector3());
	const centre = box.getCenter(new THREE.Vector3());
	// The converted c_models stand on end: the muzzle up +Y, the trigger
	// toward +Z. Lay the gun down, muzzle to the right and trigger below.
	const laid = new THREE.Group();
	model.position.sub(centre);
	laid.add(model);
	laid.setRotationFromMatrix(
		new THREE.Matrix4().makeBasis(
			new THREE.Vector3(0, 0, -1),
			new THREE.Vector3(1, 0, 0),
			new THREE.Vector3(0, -1, 0)
		)
	);
	laid.scale.setScalar(1 / Math.max(size.x, size.y, size.z));
	const gun = new THREE.Group();
	gun.add(laid);
	return gun;
}

async function buildRig(): Promise<Rig | null> {
	if (!hasWebGL() || lowPowerDevice()) {
		return null;
	}
	const kit = await loadMercKit();
	const { GLTFLoader, MeshoptDecoder, THREE } = kit;
	const loader = new GLTFLoader();
	loader.setMeshoptDecoder(MeshoptDecoder);
	// The guns, downloaded with tries and logged.
	const files = modelFiles(loader);

	const canvas = document.createElement("canvas");
	const renderer = new THREE.WebGLRenderer({
		alpha: true,
		antialias: true,
		canvas,
		powerPreference: "low-power",
		// The picture is copied to a tile right after it is drawn.
		preserveDrawingBuffer: true,
	});
	renderer.setPixelRatio(1);
	renderer.setClearColor(0x00_00_00, 0);
	renderer.setScissorTest(true);

	const scene = new THREE.Scene();
	// The loadout screen's own light, the same rig the mercs stand in
	// (tf-stage/lighting.ts, Studio): a warm key, a front fill, rims on both
	// sides, and the faint room reflection that keeps TF2's painted metal
	// from going flat and muddy, as the game's cubemaps do.
	const lighting = createLighting(kit, renderer, scene, "studio");
	// A gun's painted texture is darker than a merc's skin and cloth: the
	// item panel opens the camera up a little more so it reads on the shelf.
	renderer.toneMappingExposure = 1.55;

	const uniforms: Rig["uniforms"] = {
		uSheenAt: { value: 0 },
		uSheenPower: { value: 0 },
		uSheenTint: { value: new THREE.Color(0xff_ff_ff) },
	};
	const guns = new Map<string, Promise<Three.Group | null>>();
	const loaded: Three.Group[] = [];
	const gun = (url: string) => {
		let found = guns.get(url);
		if (!found) {
			found = files
				.loadAsync(url)
				.then((gltf) => {
					const laid = layGun(THREE, gltf.scene);
					laid.visible = false;
					laid.traverse((child) => {
						const mesh = child as Three.Mesh;
						if (!mesh.isMesh) {
							return;
						}
						mesh.frustumCulled = false;
						for (const material of materialsOf(mesh)) {
							const standard = material as Three.MeshStandardMaterial;
							if (standard.isMeshStandardMaterial) {
								// TF2 shades a gun with no real metal, but with a soft
								// phong highlight along its barrel and grips: a little
								// gloss, not the dead matt of the converted model.
								standard.metalness = Math.min(standard.metalness, 0.15);
								standard.roughness = Math.min(
									Math.max(standard.roughness, 0.5),
									0.62
								);
								addSheen(standard, uniforms);
							}
						}
					});
					scene.add(laid);
					loaded.push(laid);
					return laid;
				})
				.catch(() => null);
			guns.set(url, found);
		}
		return found;
	};

	const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 50);
	let lost = false;
	const onLost = () => {
		lost = true;
		for (const tile of tiles) {
			tile.options.onFail();
		}
	};
	canvas.addEventListener("webglcontextlost", onLost);

	return {
		camera,
		dispose() {
			canvas.removeEventListener("webglcontextlost", onLost);
			for (const laid of loaded) {
				freeMeshes(THREE, laid);
			}
			lighting.dispose();
			renderer.dispose();
			if (!lost) {
				renderer.forceContextLoss();
			}
		},
		gun,
		renderer,
		scene,
		uniforms,
	};
}

/** Where the sheen is and how bright, at a point in its period (0 to 1). */
function sheenAt(turn: number): { at: number; power: number } {
	if (turn >= SWEEP) {
		return { at: REACH, power: 0 };
	}
	const pass = turn / SWEEP;
	return {
		at: -REACH + 2 * REACH * pass,
		// It fades in and out at the ends, so it never pops.
		power: Math.sin(Math.PI * pass) ** 0.6,
	};
}

/** Draws the gun for one tile and copies the picture onto it. */
function drawTile(stage: Rig, tile: Tile, seconds: number) {
	const { canvas, context } = tile;
	const ratio = Math.min(window.devicePixelRatio || 1, 2);
	const width = Math.round(canvas.clientWidth * ratio);
	const height = Math.round(canvas.clientHeight * ratio);
	if (width < 2 || height < 2 || !tile.colors || !tile.gun) {
		return;
	}
	if (canvas.width !== width || canvas.height !== height) {
		canvas.width = width;
		canvas.height = height;
	}
	const { camera, renderer, scene, uniforms } = stage;
	const { gun } = tile;
	// The shared canvas only ever grows: tiles of two sizes then share it
	// without a new drawing buffer on every frame.
	const shared = renderer.domElement;
	if (shared.width < width || shared.height < height) {
		renderer.setSize(
			Math.max(shared.width, width),
			Math.max(shared.height, height),
			false
		);
	}
	renderer.setViewport(0, 0, width, height);
	renderer.setScissor(0, 0, width, height);

	const { still } = tile.options;
	const clock = seconds / PERIOD - tile.order * STAGGER;
	const turn = clock - Math.floor(clock);
	const { at, power } = still
		? { at: STILL_AT, power: STILL_POWER }
		: sheenAt(turn);
	// Two colours take turns, one pass each.
	const pass = still ? 0 : Math.floor(clock);
	const count = tile.colors.length;
	const tint = tile.colors[((pass % count) + count) % count];
	if (!tint) {
		return;
	}
	uniforms.uSheenTint.value.copy(tint);
	uniforms.uSheenAt.value = at;
	uniforms.uSheenPower.value = power;

	// The scene holds every weapon loaded so far: show only this tile's.
	for (const child of scene.children) {
		if (child.type === "Group") {
			child.visible = child === gun;
		}
	}
	gun.rotation.set(0, GUN_YAW, GUN_TILT);
	if (!still) {
		gun.rotation.y += Math.sin(seconds * 0.7 - tile.order) * SWAY;
	}
	// Fit the gun's length to the tile's width, with room for its turn.
	const aspect = width / height;
	const half = (FOV * Math.PI) / 360;
	const distance = Math.max(
		0.56 / (Math.tan(half) * aspect),
		0.27 / Math.tan(half)
	);
	camera.aspect = aspect;
	camera.position.set(0, 0.02, distance);
	camera.lookAt(0, 0, 0);
	camera.updateProjectionMatrix();

	renderer.clear();
	renderer.render(scene, camera);
	context.clearRect(0, 0, width, height);
	// A viewport starts at the foot of the shared canvas.
	context.drawImage(
		shared,
		0,
		shared.height - height,
		width,
		height,
		0,
		0,
		width,
		height
	);
	tile.drawn = `${width}x${height}`;
	if (!tile.ready) {
		tile.ready = true;
		tile.options.onReady();
	}
}

function loop(now: number) {
	frame = 0;
	if (!live || document.hidden) {
		return;
	}
	let moving = false;
	for (const tile of tiles) {
		if (!tile.visible) {
			continue;
		}
		if (tile.options.still) {
			const { canvas } = tile;
			const ratio = Math.min(window.devicePixelRatio || 1, 2);
			const size = `${Math.round(canvas.clientWidth * ratio)}x${Math.round(canvas.clientHeight * ratio)}`;
			if (tile.drawn !== size) {
				drawTile(live, tile, 0);
			}
			continue;
		}
		moving = true;
		drawTile(live, tile, now / 1000);
	}
	if (moving) {
		frame = requestAnimationFrame(loop);
	}
}

function wake() {
	if (!frame && live && tiles.size > 0) {
		frame = requestAnimationFrame(loop);
	}
}

function onResize() {
	wake();
}

function start() {
	watcher ??= new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				const tile = byCanvas.get(entry.target);
				if (tile) {
					tile.visible = entry.isIntersecting;
				}
			}
			wake();
		},
		{ rootMargin: "80px" }
	);
	document.addEventListener("visibilitychange", wake);
	window.addEventListener("resize", onResize);
}

function stop() {
	cancelAnimationFrame(frame);
	frame = 0;
	watcher?.disconnect();
	watcher = null;
	document.removeEventListener("visibilitychange", wake);
	window.removeEventListener("resize", onResize);
	live?.dispose();
	live = null;
	rig = null;
	nextOrder = 0;
}

/**
 * Draws a killstreak sheen on one of TF2's weapons in the canvas. Answers null when
 * the canvas cannot be drawn on; onFail says the 3D gun did not come.
 */
export function mountSheen(
	canvas: HTMLCanvasElement,
	options: SheenOptions
): SheenTile | null {
	const context = canvas.getContext("2d");
	if (!context) {
		return null;
	}
	const tile: Tile = {
		canvas,
		colors: null,
		context,
		drawn: "",
		gun: null,
		options,
		order: nextOrder,
		ready: false,
		visible: true,
	};
	nextOrder += 1;
	if (tiles.size === 0) {
		start();
	}
	tiles.add(tile);
	byCanvas.set(canvas, tile);
	watcher?.observe(canvas);

	rig ??= buildRig().catch(() => null);
	const mine = rig;
	mine.then(async (stage) => {
		if (!tiles.has(tile) || rig !== mine) {
			// Left while loading. Free a rig nobody holds any more.
			if (stage && rig !== mine && live !== stage) {
				stage.dispose();
			}
			return;
		}
		if (!stage) {
			options.onFail();
			return;
		}
		live = stage;
		const [{ THREE }, gun] = await Promise.all([
			loadMercKit(),
			stage.gun(options.weapon),
		]);
		if (!tiles.has(tile)) {
			return;
		}
		if (!gun) {
			options.onFail();
			return;
		}
		tile.gun = gun;
		tile.colors = options.colors.map((color) => new THREE.Color(color));
		wake();
	});

	return {
		dispose() {
			tiles.delete(tile);
			byCanvas.delete(canvas);
			watcher?.unobserve(canvas);
			if (tiles.size === 0) {
				stop();
			}
		},
	};
}
