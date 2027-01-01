// The podium's mercs, in 3D: the top three of a leaderboard, each in their
// class's TF2 model, wearing their own TF2 loadout and standing in TF2's
// stand pose for the weapon they hold, breathing (titan.tf's stage,
// lib/tf-stage, dresses and poses them).
//
// One WebGL canvas draws all three, never one per merc (browsers cap
// contexts). The canvas lies over the whole podium and works in CSS pixels:
// each merc stands with its feet on the top of its plinth, measured from the
// place's figure box in the page, so the plinths stay plain painted HTML.
// It draws only while it is on screen; with reduced motion it holds still.
// Each merc is stood up by podium-stage-figure.ts.

import { fitCanvas } from "@/lib/fit-canvas";
import { letContextGo } from "@/lib/gpu-queue";
import { modelFiles } from "@/lib/model-files";
import { stagePace } from "@/lib/stage-pace";
import { warmUp } from "@/lib/stage-warm-up";
import { CLASS_HEIGHTS } from "@/lib/tf-stage/classes";

import { createMercRenderer, freeMeshes, type MercKit } from "./merc-stage-kit";
import { lightStage } from "./merc-stage-look";
import { firstThenRest } from "./podium-order";
import {
	type Built,
	createFigureMaker,
	type PodiumFigure,
	TILT,
} from "./podium-stage-figure";

export type { PodiumFigure } from "./podium-stage-figure";

/** three.js, the glTF loader and SkeletonUtils, as merc-stage's loadMercKit
 * answers them. */
export type PodiumKit = MercKit;

export interface PodiumStage {
	dispose: () => void;
	/** Measures the places again, after the page moved them. */
	relayout: () => void;
	/** Stands these mercs up. A place whose merc and outfit did not change
	 * keeps its model; the others are swapped once their new one is ready. */
	setFigures: (figures: readonly PodiumFigure[]) => void;
}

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

export function createPodiumStage({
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
}): PodiumStage {
	const { GLTFLoader, MeshoptDecoder, THREE } = kit;

	const renderer = createMercRenderer(THREE, canvas, 1.3);
	// Before the reflection is drawn: a canvas made after it waits for it.
	fitCanvas(renderer);

	const scene = new THREE.Scene();
	// Straight on, in CSS pixels: x right, y up from the canvas's top edge.
	const camera = new THREE.OrthographicCamera(0, 1, 0, -1, 1, 4000);
	camera.position.set(0, 0, 2000);

	// The loadout card's own light (merc-stage-look): a soft key, a
	// front fill so faces and guns read, rims on both sides and a faint room
	// reflection so painted metal keeps a sheen instead of going black. The
	// lights are in before the first frame; the reflection follows.
	const lit = lightStage(THREE, renderer, scene, false)
		.then(() => requestDraw())
		.catch(() => undefined);
	// The podium mercs stand small: a touch more exposure than the card.
	renderer.toneMappingExposure = 1.1;

	const loader = new GLTFLoader();
	loader.setMeshoptDecoder(MeshoptDecoder);
	// Every model file, downloaded with tries and logged.
	const files = modelFiles(loader);
	type Gltf = Awaited<ReturnType<typeof files.loadAsync>>;
	const models = new Map<string, Promise<Gltf | null>>();
	function model(classId: string): Promise<Gltf | null> {
		let pending = models.get(classId);
		if (!pending) {
			pending = files.loadAsync(modelUrl(classId)).catch(() => null);
			models.set(classId, pending);
		}
		return pending;
	}
	const maker = createFigureMaker({
		kit,
		load: (url) => files.loadAsync(url),
		model,
		reducedMotion,
	});

	const slots: Slot[] = [0, 1, 2].map(() => ({
		built: null,
		key: "",
		token: 0,
	}));
	let disposed = false;

	// ---------- Placing ----------
	function frame() {
		if (!fitCanvas(renderer)) {
			return false;
		}
		const { clientWidth, clientHeight } = canvas;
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

	// Every merc breathes or plays a clip; with reduced motion all hold still.
	const animating = () => !reducedMotion && slots.some((slot) => slot.built);

	const pace = stagePace(renderer.getContext());
	function draw() {
		renderer.render(scene, camera);
		pace.drawn();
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
		if (gathered < 1 / 30 || !pace.free()) {
			return;
		}
		// Each breathes from its own point in the breath (the stage starts
		// each somewhere else), out of step like three mercs waiting.
		for (const { built } of slots) {
			built?.merc.animate(gathered, clock.elapsedTime);
		}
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
	const intersection = new IntersectionObserver((entries) => {
		visible = Boolean(entries.at(-1)?.isIntersecting);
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
		const coming: (() => Promise<void>)[] = [];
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
			coming.push(async () => {
				try {
					const built = current() ? await maker.build(figure, current) : null;
					if (!built) {
						return;
					}
					// The reflection changes every shader: it goes in first.
					await lit;
					await warmUp({
						camera,
						renderer,
						roots: [built.holder],
						scene,
						stale: () => !current(),
					});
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
				} catch {
					// That merc keeps the flat art.
				}
			});
		});
		firstThenRest(coming, (stand) => stand());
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
				letContextGo(renderer.getContext());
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
