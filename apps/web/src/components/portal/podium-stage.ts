// The podium's mercs, in 3D: the top three of a leaderboard, each in their
// class's TF2 model, wearing their own TF2 loadout (merc-dress.ts) and
// standing in TF2's stand pose for the weapon they hold, breathing.
//
// One WebGL canvas draws all three, never one per merc (browsers cap
// contexts). The canvas lies over the whole podium and works in CSS pixels:
// each merc stands with its feet on the top of its plinth, measured from the
// place's figure box in the page, so the plinths stay plain painted HTML.
// It draws only while it is on screen; with reduced motion it holds still.
// Each merc is stood up by podium-stage-figure.ts.

import { createMercRenderer, freeMeshes, type MercKit } from "./merc-stage-kit";
import { BREATH_SPEED, createBreather } from "./merc-stage-pose";
import {
	type Built,
	createFigureMaker,
	type PodiumFigure,
	TILT,
} from "./podium-stage-figure";

export type { PodiumFigure } from "./podium-stage-figure";

/** three.js and the glTF loader, as merc-stage's loadMercKit answers them. */
export type PodiumKit = MercKit;

export interface PodiumStage {
	dispose: () => void;
	/** Measures the places again, after the page moved them. */
	relayout: () => void;
	/** Stands these mercs up. A place whose merc and outfit did not change
	 * keeps its model; the others are swapped once their new one is ready. */
	setFigures: (figures: readonly PodiumFigure[]) => void;
}

/** How tall each class stands next to the others, a Medic being 1. */
const CLASS_HEIGHTS: Readonly<Record<string, number>> = {
	demoman: 0.97,
	engineer: 0.9,
	heavy: 1.07,
	medic: 1,
	pyro: 0.97,
	scout: 0.94,
	sniper: 1.02,
	soldier: 0.98,
	spy: 1,
};

/** A Medic's height as a share of the figure box; the rest is hat room. */
const FILL = 0.8;
/** The widest a merc may get, as a share of its box, before it shrinks. */
const MAX_WIDE = 1.2;

/** Same merc, same outfit: nothing to rebuild. */
export function podiumFigureKey(figure: PodiumFigure): string {
	return `${figure.classId}:${JSON.stringify(figure.loadout)}`;
}

interface Slot {
	built: Built | null;
	key: string;
	token: number;
}

export async function createPodiumStage({
	canvas,
	kit,
	modelUrl,
	onDrawn,
	reducedMotion,
	zone,
}: {
	canvas: HTMLCanvasElement;
	kit: PodiumKit;
	/** The class's merc model. */
	modelUrl: (classId: string) => string;
	/** Tells which places have their merc drawn, as that changes. */
	onDrawn: (places: ReadonlySet<number>) => void;
	reducedMotion: boolean;
	/** The figure box of a place: the merc stands on its bottom edge. */
	zone: (place: number) => Element | null;
}): Promise<PodiumStage> {
	const { GLTFLoader, MeshoptDecoder, THREE } = kit;
	const { clone } = await import("three/examples/jsm/utils/SkeletonUtils.js");

	const renderer = createMercRenderer(THREE, canvas, 1.3);

	const scene = new THREE.Scene();
	// Straight on, in CSS pixels: x right, y up from the canvas's top edge.
	const camera = new THREE.OrthographicCamera(0, 1, 0, -1, 1, 4000);
	camera.position.set(0, 0, 2000);

	// TF2's loadout light (merc-stage): a warm key, a cool fill from below and
	// a bright rim that cuts the merc out of the dark backdrop.
	scene.add(new THREE.HemisphereLight(0xff_f1_dc, 0x5b_4a_3c, 1.85));
	const key = new THREE.DirectionalLight(0xff_e2_b8, 2.4);
	key.position.set(-2, 3, 4);
	scene.add(key);
	const rim = new THREE.DirectionalLight(0xff_f6_e6, 3);
	rim.position.set(2.5, 2.5, -3);
	scene.add(rim);
	// Warm light thrown up off the metal plinths.
	const bounce = new THREE.DirectionalLight(0xff_c8_7a, 0.7);
	bounce.position.set(0, -2, 2.5);
	scene.add(bounce);

	const loader = new GLTFLoader();
	loader.setMeshoptDecoder(MeshoptDecoder);
	type Gltf = Awaited<ReturnType<typeof loader.loadAsync>>;
	const models = new Map<string, Promise<Gltf | null>>();
	function model(classId: string): Promise<Gltf | null> {
		let pending = models.get(classId);
		if (!pending) {
			pending = loader.loadAsync(modelUrl(classId)).catch(() => null);
			models.set(classId, pending);
		}
		return pending;
	}
	const maker = createFigureMaker({
		THREE,
		clone,
		load: (url) => loader.loadAsync(url),
		model,
		reducedMotion,
	});

	const slots: Slot[] = [0, 1, 2].map(() => ({
		built: null,
		key: "",
		token: 0,
	}));
	let disposed = false;
	const breathe = createBreather(THREE);
	const breathPhase = Math.random() * Math.PI * 2;

	// ---------- Placing ----------
	function frame() {
		const { clientWidth, clientHeight } = canvas;
		if (!(clientWidth && clientHeight)) {
			return false;
		}
		renderer.setSize(clientWidth, clientHeight, false);
		camera.left = 0;
		camera.right = clientWidth;
		camera.top = 0;
		camera.bottom = -clientHeight;
		camera.updateProjectionMatrix();
		const area = canvas.getBoundingClientRect();
		slots.forEach(({ built }, place) => {
			const box = zone(place)?.getBoundingClientRect();
			if (!built) {
				return;
			}
			if (!(box?.width && box.height)) {
				built.holder.visible = false;
				return;
			}
			built.holder.visible = true;
			const tall = box.height * FILL * (CLASS_HEIGHTS[built.classId] ?? 1);
			let scale = built.height > 0 ? tall / built.height : 1;
			if (built.width * scale > box.width * MAX_WIDE) {
				scale = (box.width * MAX_WIDE) / built.width;
			}
			built.holder.scale.setScalar(scale / Math.cos(TILT));
			built.holder.position.set(
				box.left + box.width / 2 - area.left,
				-(box.bottom - area.top),
				0
			);
		});
		return true;
	}

	// ---------- Drawing on demand ----------
	let visible = false;
	let queued = 0;
	const clock = new THREE.Clock();
	let gathered = 0;

	const animating = () =>
		!reducedMotion &&
		slots.some(
			(slot) => slot.built && (slot.built.mixer || slot.built.breath.length > 0)
		);

	function draw() {
		renderer.render(scene, camera);
	}
	function requestDraw() {
		if (queued || disposed) {
			return;
		}
		queued = requestAnimationFrame(() => {
			queued = 0;
			draw();
		});
	}
	function loop() {
		// Breathing is slow: 30 frames a second is plenty.
		gathered += Math.min(clock.getDelta(), 0.1);
		if (gathered < 1 / 30) {
			return;
		}
		slots.forEach(({ built }, place) => {
			if (!built) {
				return;
			}
			built.mixer?.update(gathered);
			// Out of step with each other, like three mercs waiting.
			const wave = Math.sin(
				clock.elapsedTime * BREATH_SPEED + breathPhase + place * 2.1
			);
			breathe(built.breath, wave);
		});
		gathered = 0;
		draw();
	}
	function updateLoop() {
		const run = visible && !document.hidden && animating() && !disposed;
		if (run) {
			clock.getDelta();
			renderer.setAnimationLoop(loop);
		} else {
			renderer.setAnimationLoop(null);
			if (visible && !disposed) {
				requestDraw();
			}
		}
	}

	const resizeObserver = new ResizeObserver(() => {
		if (frame()) {
			requestDraw();
		}
	});
	resizeObserver.observe(canvas);
	const intersection = new IntersectionObserver(([entry]) => {
		visible = Boolean(entry?.isIntersecting);
		updateLoop();
	});
	intersection.observe(canvas);
	const onVisibility = () => updateLoop();
	document.addEventListener("visibilitychange", onVisibility);

	function drawnPlaces(): ReadonlySet<number> {
		const set = new Set<number>();
		slots.forEach((slot, place) => {
			if (slot.built) {
				set.add(place);
			}
		});
		return set;
	}

	function setFigures(figures: readonly PodiumFigure[]) {
		if (disposed) {
			return;
		}
		slots.forEach((slot, place) => {
			const figure = figures.find((entry) => entry.place === place);
			const wanted = figure ? podiumFigureKey(figure) : "";
			if (wanted === slot.key) {
				return;
			}
			slot.key = wanted;
			slot.token += 1;
			const mine = slot.token;
			if (!figure) {
				if (slot.built) {
					maker.release(slot.built);
					slot.built = null;
					onDrawn(drawnPlaces());
					updateLoop();
				}
				return;
			}
			const current = () => !disposed && slot.token === mine;
			maker
				.build(figure, current)
				.then((built) => {
					if (!built) {
						return;
					}
					if (!current()) {
						maker.release(built);
						return;
					}
					if (slot.built) {
						maker.release(slot.built);
					}
					slot.built = built;
					scene.add(built.holder);
					frame();
					draw();
					onDrawn(drawnPlaces());
					updateLoop();
				})
				.catch(() => {
					// That merc keeps the flat art.
				});
		});
	}

	frame();

	return {
		dispose() {
			disposed = true;
			renderer.setAnimationLoop(null);
			if (queued) {
				cancelAnimationFrame(queued);
			}
			resizeObserver.disconnect();
			intersection.disconnect();
			document.removeEventListener("visibilitychange", onVisibility);
			for (const slot of slots) {
				slot.token += 1;
				if (slot.built) {
					maker.release(slot.built);
					slot.built = null;
				}
			}
			maker.dispose();
			// The clones share these, so one pass over each loaded model frees
			// all of them, also a model that lands after the unmount.
			for (const pending of models.values()) {
				pending.then((gltf) => gltf && freeMeshes(THREE, gltf.scene));
			}
			renderer.dispose();
			// Give the context back now, but only once the canvas is gone: a
			// remount (React's strict mode) may already draw on it.
			if (!canvas.isConnected) {
				renderer.forceContextLoss();
			}
		},
		relayout() {
			if (frame()) {
				requestDraw();
			}
		},
		setFigures,
	};
}
