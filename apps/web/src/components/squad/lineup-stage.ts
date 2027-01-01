// The squad lineup's WebGL stage: one canvas, one camera, every merc of the
// lineup in their class model wearing their real TF2 loadout and standing in
// TF2's stand pose for the weapon in their hands, breathing (titan.tf's
// stage, lib/tf-stage, dresses and poses them; lineup-stage-kit.ts).
// A long squad stands in rows, the way a team photo does: the front row on
// the floor, each row behind it on a riser one row higher.
//
// The camera is orthographic so each merc stands exactly over its place and
// the HTML on the floor (spots, plates, the traced shapes of class-shapes.ts)
// lines up with the models without projecting anything: the view is the
// longest row plus STAGE_MARGIN of a column at each side (or wider, when a
// column would pass maxColumnPx), one column is one unit, the feet of a
// front-row merc at depth z sit `feetPx - z * TILT_SIN * column` pixels from
// the bottom of the set, and each rank behind stands smaller and higher
// (lineup-rows.ts).
//
// No React and no markup here, so a test page can drive it on its own.

import { fitCanvas } from "@/lib/fit-canvas";
import { letContextGo } from "@/lib/gpu-queue";
import { modelFiles } from "@/lib/model-files";
import { stageLoop } from "@/lib/stage-loop";
import { stagePace } from "@/lib/stage-pace";
import { warmUp } from "@/lib/stage-warm-up";

import {
	createMercRenderer,
	loadMercKit,
	mercModelUrl,
} from "../portal/merc-stage-kit";
import { arrive } from "./lineup-stage-arrive";
import {
	type Built,
	buildMerc,
	figureKey,
	lightRoom,
	releaseModel,
	type StageFigure,
	shadowTexture,
} from "./lineup-stage-kit";
import { createStageLooks } from "./lineup-stage-look";
import { stagePoses } from "./lineup-stage-poses";
import {
	leavePair,
	pairClips,
	type StagePair,
	standsPaired,
	startPair,
} from "./lineup-stage-pairs";
import { arrangeMercs, placeMerc } from "./lineup-stage-place";
import {
	type LineupStage,
	STAGE_MARGIN,
	STAGE_TILT,
	type StageHead,
	type StageLayout,
} from "./lineup-stage-sizes";
import {
	endTaunt,
	latestTurns,
	type StageTaunt,
	startTaunt,
	stepTaunt,
	tauntClips,
} from "./lineup-stage-taunts";

export type { StageFigure } from "./lineup-stage-kit";
// The stage's measures and shapes live in lineup-stage-sizes.ts.
export type {
	LineupStage,
	StageHead,
	StageLayout,
} from "./lineup-stage-sizes";

export async function createLineupStage(
	canvas: HTMLCanvasElement,
	reducedMotion: boolean
): Promise<LineupStage> {
	const mercKit = await loadMercKit();
	const { GLTFLoader, MeshoptDecoder, THREE } = mercKit;

	const renderer = createMercRenderer(THREE, canvas, 1);
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
	// Before the reflection is drawn: a canvas made after it waits for it.
	fitCanvas(renderer);

	const scene = new THREE.Scene();
	const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 80);
	const room = await lightRoom(THREE, renderer, scene);
	const looks = createStageLooks(THREE, canvas, camera);

	const crew = new THREE.Group();
	scene.add(crew);
	const shadows = new THREE.Group();
	scene.add(shadows);
	const blob = shadowTexture(THREE);
	const blobGeometry = new THREE.PlaneGeometry(1, 1);
	const blobMaterial = new THREE.MeshBasicMaterial({
		depthWrite: false,
		map: blob,
		transparent: true,
	});
	// Never on stage: a merc's first picture need not wait for his shadow.
	const shade = new THREE.Mesh(blobGeometry, blobMaterial);

	const loader = new GLTFLoader();
	loader.setMeshoptDecoder(MeshoptDecoder);
	// Every model and taunt file, downloaded with tries and logged.
	const files = modelFiles(loader);
	type Gltf = Awaited<ReturnType<typeof files.loadAsync>>;
	const models = new Map<string, Promise<Gltf | null>>();
	function model(classId: string): Promise<Gltf | null> {
		let pending = models.get(classId);
		if (!pending) {
			pending = files.loadAsync(mercModelUrl(classId)).catch(() => null);
			models.set(classId, pending);
		}
		return pending;
	}

	let layout: StageLayout = { feetPx: 0, maxColumnPx: 210, perRow: 1 };
	let disposed = false;
	let token = 0;
	/** The mercs on stage now, and built ones off stage for a later call. */
	let live: Built[] = [];
	let spare: Built[] = [];
	/** One column in pixels, as last framed. */
	let columnPx = 1;

	function frame() {
		if (!fitCanvas(renderer)) {
			return;
		}
		const { clientWidth, clientHeight } = canvas;
		// One column, one unit: the longest row and its margins fill the
		// view, unless that would make a column wider than maxColumnPx.
		const fit = clientWidth / (Math.max(1, layout.perRow) + 2 * STAGE_MARGIN);
		const unit = Math.min(fit, layout.maxColumnPx);
		const half = clientWidth / (2 * unit);
		const height = clientHeight / unit;
		camera.left = -half;
		camera.right = half;
		camera.top = height / 2;
		camera.bottom = -height / 2;
		// Aim so a front-row merc at depth 0 has its feet feetPx over the
		// bottom edge.
		const middle = (height / 2 - layout.feetPx / unit) / Math.cos(STAGE_TILT);
		camera.position.set(0, middle + 20 * Math.tan(STAGE_TILT), 20);
		camera.lookAt(0, middle, 0);
		camera.updateProjectionMatrix();
		columnPx = unit;
		arrangeMercs(live, layout, unit, half);
	}

	// ---------- Drawing on demand ----------
	let visible = false;
	let queued = 0;
	const clock = new THREE.Clock();
	let gathered = 0;
	// Every merc breathes or plays a clip; with reduced motion only a taunt
	// moves.
	const animating = () =>
		live.some((built) => built.taunt) || (!reducedMotion && live.length > 0);
	/** Which place each merc on stage stands in. */
	let columns = new Map<number, Built>();

	const clipOf = tauntClips(files);
	const latest = latestTurns();
	/** The pose each merc equipped, under any taunt he plays. */
	const poses = stagePoses({
		THREE,
		clipOf,
		reducedMotion,
		release: looks.release,
		requestDraw,
	});
	async function playTaunt(
		column: number,
		taunt: StageTaunt
	): Promise<boolean> {
		const built = columns.get(column);
		if (!built || disposed) {
			return false;
		}
		const clip = await latest([built], () => clipOf(built, taunt));
		// The squad may have changed while the file loaded.
		if (!clip || disposed || columns.get(column) !== built) {
			return false;
		}
		if (clip.keepsWeapon) {
			poses.showWeapon(built);
		}
		leavePair(built);
		begin(() => startTaunt(THREE, built, clip, taunt, reducedMotion));
		return true;
	}
	/** Starts what `start` does to the mercs, and draws it. */
	function begin(start: () => void) {
		// A taunt notes the pose it goes back to: not a turned head.
		looks.release(live);
		start();
		// As it was for the frame drawn now; the loop eases it out.
		looks.turn(columns, 0);
		arrangeMercs(live, layout, columnPx, camera.right);
		updateLoop();
		requestDraw();
	}
	async function playPair(
		starter: number,
		joiner: number,
		pair: StagePair
	): Promise<boolean> {
		const one = columns.get(starter);
		const two = columns.get(joiner);
		if (!(one && two) || one === two) {
			// A partner who is not here: the other one plays it alone.
			return playTaunt(one ? starter : joiner, pair.opening);
		}
		const clips = await latest([one, two], () =>
			pairClips(clipOf, [one, two], pair)
		);
		if (!clips || disposed || !(live.includes(one) && live.includes(two))) {
			return false;
		}
		begin(() => startPair(THREE, [one, two], clips, reducedMotion));
		return true;
	}

	// ---------- Where the heads are ----------
	let headListener: ((heads: readonly StageHead[]) => void) | null = null;
	const headPoint = new THREE.Vector3();
	/** Each merc's head as just drawn: the head bone, up to the top of the
	 * bare head. A model with no head bone answers the top of where it
	 * stands. */
	function reportHeads() {
		const { clientWidth, clientHeight } = canvas;
		if (!(headListener && clientWidth && clientHeight)) {
			return;
		}
		// Pixels to a stage unit, up the screen.
		const unit = clientHeight / (camera.top - camera.bottom);
		const heads: StageHead[] = [];
		for (const [column, built] of columns) {
			const size = built.holder.scale.y;
			if (built.head) {
				headPoint.setFromMatrixPosition(built.head.matrixWorld);
				headPoint.y += built.headLift * size;
			} else {
				headPoint.copy(built.holder.position);
				headPoint.y += built.height * size;
			}
			headPoint.project(camera);
			heads.push({
				busy: built.taunt !== null,
				column,
				crown: built.crown * size * unit * Math.cos(STAGE_TILT),
				paired: standsPaired(built),
				x: ((headPoint.x + 1) / 2) * clientWidth,
				y: ((1 - headPoint.y) / 2) * clientHeight,
			});
		}
		headListener(heads);
	}

	const pace = stagePace(renderer.getContext());
	function draw() {
		renderer.render(scene, camera);
		pace.drawn();
		reportHeads();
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
	const drawing = stageLoop(() => {
		// Breathing is slow: 30 frames a second is plenty and halves the work.
		gathered += Math.min(clock.getDelta(), 0.1);
		if (gathered < 1 / 30 || !pace.free()) {
			return false;
		}
		const now = clock.elapsedTime;
		looks.release(live);
		for (const built of live) {
			if (stepTaunt(built, reducedMotion) || poses.step(built, gathered)) {
				continue;
			}
			built.merc.animate(gathered, now);
		}
		if (live.some((built) => built.pair)) {
			arrangeMercs(live, layout, columnPx, camera.right);
		}
		looks.turn(columns, gathered);
		gathered = 0;
		draw();
		return true;
	});
	function updateLoop() {
		const run = visible && !document.hidden && animating() && !disposed;
		if (run) {
			clock.getDelta();
			drawing.start();
		} else {
			drawing.stop();
			if (visible && !disposed) {
				requestDraw();
			}
		}
	}

	const resizeObserver = new ResizeObserver(() => {
		frame();
		requestDraw();
	});
	resizeObserver.observe(canvas);
	const intersection = new IntersectionObserver((entries) => {
		visible = Boolean(entries.at(-1)?.isIntersecting);
		updateLoop();
	});
	intersection.observe(canvas);
	const onVisibility = () => updateLoop();
	document.addEventListener("visibilitychange", onVisibility);

	const kit = {
		isDisposed: () => disposed,
		kit: mercKit,
		loader: files,
		model,
		reducedMotion,
	};

	function place(built: Built, figure: StageFigure) {
		crew.add(built.holder);

		const shadow = new THREE.Mesh(blobGeometry, blobMaterial);
		shadow.rotation.x = -Math.PI / 2;
		shadows.add(shadow);
		placeMerc(built, figure, shadow);
	}

	/** Keeps a few built mercs off stage for the next poll, frees the rest. */
	function keepSpare(list: Built[]) {
		looks.release(list);
		for (const built of list) {
			endTaunt(built);
			built.pair = null;
			built.holder.removeFromParent();
		}
		spare = list;
		while (spare.length > 10) {
			spare.shift()?.release();
		}
	}

	async function setFigures(
		figures: readonly StageFigure[],
		next: StageLayout,
		onStood?: (columns: readonly number[]) => void
	): Promise<readonly number[]> {
		token += 1;
		const mine = token;
		const stale = () => disposed || mine !== token;
		// A merc already built in the same class and the same loadout is
		// reused, so a member joining does not rebuild the whole lineup.
		const pool = [...live, ...spare];
		const claimed = new Set<Built>();
		/** Built by this call and not on stage yet. */
		const fresh = new Set<Built>();

		function stand(mercs: readonly (Built | null)[]): readonly number[] {
			shadows.clear();
			layout = { ...next, perRow: Math.max(1, next.perRow) };
			live = [];
			columns = new Map();
			figures.forEach((figure, index) => {
				const built = mercs[index];
				if (built) {
					place(built, figure);
					live.push(built);
					columns.set(figure.column, built);
					fresh.delete(built);
				}
			});
			spare = spare.filter((built) => !live.includes(built));
			frame();
			draw();
			updateLoop();
			return [...columns.keys()];
		}

		const mercs = await arrive(figures, {
			kept(figure) {
				const wanted = figureKey(figure);
				const reuse = pool.find(
					(built) => built.key === wanted && !claimed.has(built)
				);
				if (!reuse) {
					return null;
				}
				claimed.add(reuse);
				return poses.wear(reuse, figure.poseId);
			},
			async make(figure) {
				const built = await buildMerc(kit, figure).catch(() => null);
				if (built) {
					fresh.add(built);
					await poses.wear(built, figure.poseId);
					const roots = [built.holder, shade];
					await warmUp({ camera, renderer, roots, scene, stale });
				}
				return built;
			},
			oneByOne: () => live.every((built) => claimed.has(built)),
			stale,
			stand: (ready) => onStood?.(stand(ready)),
		});
		if (disposed) {
			for (const built of fresh) {
				built.release();
			}
			return [];
		}
		if (mine !== token) {
			// Overtaken by a newer call: keep what was built for it.
			spare = [...spare, ...fresh];
			while (spare.length > 10) {
				spare.shift()?.release();
			}
			return [];
		}
		// From the lists as they are now: a call overtaken meanwhile may have
		// added to the spares.
		keepSpare(
			[...new Set([...live, ...spare])].filter(
				(built) => !mercs.includes(built)
			)
		);
		return stand(mercs);
	}

	return {
		aimTo(column, clientX, clientY) {
			const built = columns.get(column);
			return built ? looks.aimTo(built, clientX, clientY) : null;
		},
		dispose() {
			disposed = true;
			token += 1;
			drawing.stop();
			if (queued) {
				cancelAnimationFrame(queued);
			}
			for (const built of live) {
				endTaunt(built);
			}
			headListener = null;
			resizeObserver.disconnect();
			intersection.disconnect();
			document.removeEventListener("visibilitychange", onVisibility);
			for (const built of [...live, ...spare]) {
				built.release();
			}
			live = [];
			spare = [];
			shadows.clear();
			blobGeometry.dispose();
			blobMaterial.dispose();
			blob.dispose();
			room.dispose();
			// The clones share these, so one pass over each loaded model frees
			// all of them, also a model that lands after the unmount.
			for (const pending of models.values()) {
				pending.then((gltf) => gltf && releaseModel(THREE, gltf.scene));
			}
			renderer.dispose();
			// Give the context back now rather than at garbage collection, but
			// only once the canvas is gone: a remount (React's strict mode) may
			// already draw on the same canvas and the same context.
			if (!canvas.isConnected) {
				letContextGo(renderer.getContext());
			}
		},
		// With reduced motion the loop never turns a head: all of them hold still.
		look: looks.want,
		onHeads(listener) {
			headListener = listener;
			if (listener && !disposed) {
				requestDraw();
			}
		},
		playPair,
		playTaunt,
		setFigures,
	};
}
