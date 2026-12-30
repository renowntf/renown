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

import { letContextGo } from "@/lib/gpu-queue";
import { modelFiles } from "@/lib/model-files";
import { stagePace } from "@/lib/stage-pace";
import { warmUp } from "@/lib/stage-warm-up";

import { loadMercKit, mercModelUrl } from "../portal/merc-stage-kit";
import { facingYaw, RANK_LIFT, rankScale } from "./lineup-rows";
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
	CLASS_HEIGHTS,
	CLASS_YAW,
	columnDepth,
	FORWARD_SCALE,
	type LineupStage,
	MERC_HEIGHT,
	ROW_BACK,
	STAGE_MARGIN,
	STAGE_TILT,
	STAGE_YAW,
	type StageHead,
	type StageLayout,
	TILT_SIN,
} from "./lineup-stage-sizes";
import {
	endTaunt,
	latestTaunt,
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

	const renderer = new THREE.WebGLRenderer({
		alpha: true,
		antialias: true,
		canvas,
		powerPreference: "low-power",
	});
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	renderer.toneMapping = THREE.NeutralToneMapping;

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

	/** Stands each rank behind the one in front: smaller, and higher on
	 * screen. The camera has no perspective, so the stage gives the depth
	 * itself. How high depends on the column's width in pixels (the plates'
	 * floor is in pixels), so this runs on every resize. */
	function arrange(unit: number) {
		for (const built of live) {
			const { row, scale, shadow, x, z } = built.place;
			const back = z * scale - row * ROW_BACK;
			// On screen a point is up by y cos(tilt) - z sin(tilt) columns from
			// the front rank's feet. A rank's feet belong RANK_LIFT columns
			// higher per rank, over a floor that shrinks with the rank.
			const up =
				row * (RANK_LIFT + (layout.rankLiftPx ?? 0) / unit) +
				(layout.feetPx * (scale - 1)) / unit -
				z * scale * TILT_SIN;
			const y = (up + back * TILT_SIN) / Math.cos(STAGE_TILT);
			built.holder.position.set(x, y, back);
			shadow?.position.set(x, y + 0.002, back);
		}
	}

	function frame() {
		const { clientWidth, clientHeight } = canvas;
		if (!(clientWidth && clientHeight)) {
			return;
		}
		renderer.setSize(clientWidth, clientHeight, false);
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
		arrange(unit);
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
	const tauntOf = latestTaunt(clipOf);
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
		const clip = await tauntOf(built, taunt);
		// The squad may have changed while the file loaded.
		if (!clip || disposed || columns.get(column) !== built) {
			return false;
		}
		// The taunt notes the pose it goes back to: not a turned head.
		looks.release(live);
		if (clip.keepsWeapon) {
			poses.showWeapon(built);
		}
		startTaunt(THREE, built, clip, taunt, reducedMotion);
		// As it was for the frame drawn now; the loop eases it out.
		looks.turn(columns, 0);
		updateLoop();
		requestDraw();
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
	function loop() {
		// Breathing is slow: 30 frames a second is plenty and halves the work.
		gathered += Math.min(clock.getDelta(), 0.1);
		if (gathered < 1 / 30 || !pace.free()) {
			return;
		}
		const now = clock.elapsedTime;
		looks.release(live);
		for (const built of live) {
			if (stepTaunt(built, reducedMotion) || poses.step(built, gathered)) {
				continue;
			}
			built.merc.animate(gathered, now);
		}
		looks.turn(columns, gathered);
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
		const rank = rankScale(figure.row);
		const tall =
			MERC_HEIGHT *
			(CLASS_HEIGHTS[figure.classId] ?? 1) *
			(figure.forward ? FORWARD_SCALE : 1) *
			figure.scale *
			rank;
		built.holder.scale.setScalar(built.height > 0 ? tall / built.height : 1);
		// Towards the middle of its row (lineup-rows.ts facingYaw).
		built.holder.rotation.y = facingYaw(
			CLASS_YAW[figure.classId] ?? STAGE_YAW,
			figure.spot - (figure.rowSize - 1) / 2 + figure.nudge,
			figure.forward
		);
		crew.add(built.holder);

		const shadow = new THREE.Mesh(blobGeometry, blobMaterial);
		shadow.rotation.x = -Math.PI / 2;
		const wide = (figure.forward ? 1.05 : 0.95) * figure.scale * rank;
		shadow.scale.set(wide, 0.6 * figure.scale * rank, 1);
		shadows.add(shadow);
		// Each rank is centred on its own, so the rank behind stands in the
		// gaps of the one in front.
		built.place = {
			row: figure.row,
			scale: rank,
			shadow,
			x: (figure.spot - (figure.rowSize - 1) / 2 + figure.nudge) * rank,
			z: columnDepth(figure.spot, figure.forward),
		};
	}

	/** Keeps a few built mercs off stage for the next poll, frees the rest. */
	function keepSpare(list: Built[]) {
		looks.release(list);
		for (const built of list) {
			endTaunt(built);
			built.holder.removeFromParent();
		}
		spare = list;
		while (spare.length > 10) {
			spare.shift()?.release();
		}
	}

	async function setFigures(
		figures: readonly StageFigure[],
		next: StageLayout
	): Promise<readonly number[]> {
		token += 1;
		const mine = token;
		// A merc already built in the same class and the same loadout is
		// reused, so a member joining does not rebuild the whole lineup.
		const pool = [...live, ...spare];
		const claimed = new Set<Built>();
		const fresh: Built[] = [];
		const answers = await Promise.all(
			figures.map((figure) => {
				const wanted = figureKey(figure);
				const reuse = pool.find(
					(built) => built.key === wanted && !claimed.has(built)
				);
				if (reuse) {
					claimed.add(reuse);
					return poses.wear(reuse, figure.poseId);
				}
				return buildMerc(kit, figure).then((built) => {
					if (built) {
						fresh.push(built);
					}
					return built && poses.wear(built, figure.poseId);
				});
			})
		);
		await warmUp({
			camera,
			renderer,
			roots: fresh.map((built) => built.holder),
			scene,
			stale: () => disposed || mine !== token,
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
		const shown = new Set(answers.filter((built): built is Built => !!built));
		// From the lists as they are now: a call overtaken meanwhile may have
		// added to the spares.
		keepSpare(
			[...new Set([...live, ...spare])].filter((built) => !shown.has(built))
		);
		shadows.clear();
		layout = { ...next, perRow: Math.max(1, next.perRow) };
		const drawn: number[] = [];
		live = [];
		columns = new Map();
		figures.forEach((figure, index) => {
			const built = answers[index];
			if (!built) {
				return;
			}
			place(built, figure);
			live.push(built);
			columns.set(figure.column, built);
			drawn.push(figure.column);
		});
		frame();
		draw();
		updateLoop();
		return drawn;
	}

	return {
		aimTo(column, clientX, clientY) {
			const built = columns.get(column);
			return built ? looks.aimTo(built, clientX, clientY) : null;
		},
		dispose() {
			disposed = true;
			token += 1;
			renderer.setAnimationLoop(null);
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
		playTaunt,
		setFigures,
	};
}
